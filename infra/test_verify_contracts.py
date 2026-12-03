import unittest

from verify_contracts import controller_operations, operations


class ContractChecks(unittest.TestCase):
    def document(self):
        return {'openapi': '3.0.3', 'info': {'version': '1.0.0'},
                'security': [{'bearer': []}], 'components': {'schemas': {'Item': {'type': 'object'}},
                                                             'securitySchemes': {'bearer': {'type': 'http', 'scheme': 'bearer'}}},
                'paths': {'/api/v1/items/{id}': {'get': {
                    'operationId': 'getItem', 'parameters': [{'in': 'path', 'name': 'id', 'required': True}],
                    'responses': {'200': {'description': 'ok', 'schema': {'$ref': '#/components/schemas/Item'}}}}}}}

    def test_valid_contract(self):
        declared, errors = operations(self.document())
        self.assertEqual(declared, {('GET', '/api/v1/items/{}')})
        self.assertEqual(errors, [])

    def test_missing_authentication_and_path_parameter_are_rejected(self):
        doc = self.document()
        doc['security'] = []
        doc['paths']['/api/v1/items/{id}']['get']['parameters'] = []
        _, errors = operations(doc)
        self.assertTrue(any('authentication' in error for error in errors))
        self.assertTrue(any('path parameter' in error for error in errors))

    def test_unresolved_reference_and_duplicate_operation_are_rejected(self):
        doc = self.document()
        op = doc['paths']['/api/v1/items/{id}']['get']
        op['responses']['200']['schema']['$ref'] = '#/components/schemas/Missing'
        doc['paths']['/api/v1/other'] = {'get': {'operationId': 'getItem', 'responses': {'200': {}}}}
        _, errors = operations(doc)
        self.assertTrue(any('unresolved reference' in error for error in errors))
        self.assertTrue(any('duplicate operationId' in error for error in errors))

    def test_anonymous_alternative_and_unknown_scheme_are_rejected(self):
        for security in ([{}], [{'missing': []}], [{'bearer': []}, {}]):
            with self.subTest(security=security):
                doc = self.document()
                doc['security'] = security
                _, errors = operations(doc)
                self.assertTrue(any('authentication' in error for error in errors))


if __name__ == '__main__':
    unittest.main()

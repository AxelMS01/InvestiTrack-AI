import importlib.util
import os
from pathlib import Path
import unittest
from unittest.mock import patch
from urllib.parse import unquote

os.environ.setdefault('PUBLIC_ORIGIN', 'https://example.invalid')
spec = importlib.util.spec_from_file_location('extractor_setup', Path(__file__).with_name('configure-text-extractor.py'))
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)


class ExtractorSetupTests(unittest.TestCase):
    def run_setup(self, existing):
        client = {'id': 'client-id', 'clientId': 'text-extractor', 'enabled': True,
                  'publicClient': False, 'serviceAccountsEnabled': True, 'fullScopeAllowed': False}
        clients = [client] if existing else []
        attached = [{'id': 'default-id', 'name': 'profile'}]
        mappers = []
        deleted = []
        def request(path, method='GET', body=None, token=None, form=False):
            if path.endswith('/token'):
                return {'access_token': 'synthetic'}
            if '/clients?clientId=' in path:
                return clients[:]
            if path.endswith('/clients') and method == 'POST':
                clients.append(client)
                return None
            if path.endswith('/default-client-scopes') and method == 'GET':
                return attached[:]
            if '/default-client-scopes/' in path and method == 'DELETE':
                deleted.append(path.rsplit('/', 1)[-1])
                attached[:] = [item for item in attached if item['id'] != deleted[-1]]
                return None
            if '/default-client-scopes/' in path and method == 'PUT':
                name = unquote(path.rsplit('/', 1)[-1])
                attached.append({'id': name, 'name': name})
                return None
            if path.endswith('/protocol-mappers/models') and method == 'GET':
                return mappers[:]
            if path.endswith('/protocol-mappers/models') and method == 'POST':
                mappers.append(body)
                return None
            raise AssertionError((path, method))
        env = {'EXTRACTOR_CLIENT_SECRET': 'synthetic', 'KEYCLOAK_SETUP_ADMIN_USERNAME': 'admin',
               'KEYCLOAK_SETUP_ADMIN_PASSWORD': 'synthetic'}
        with patch.dict(os.environ, env), patch.object(setup.realm, 'request', side_effect=request), \
                patch.object(setup.realm, 'ensure_client_scope', side_effect=lambda root, token, name: {'id': name, 'name': name}):
            if existing:
                with self.assertRaises(SystemExit): setup.main()
            else:
                setup.main()
        return deleted, attached

    def test_removes_implicit_defaults_only_from_new_client(self):
        deleted, scopes = self.run_setup(False)
        self.assertEqual(deleted, ['default-id'])
        self.assertEqual({item['name'] for item in scopes}, {'document:extract', 'document:process'})

    def test_existing_client_with_unexpected_scope_is_not_changed(self):
        deleted, scopes = self.run_setup(True)
        self.assertEqual(deleted, [])
        self.assertEqual(scopes[0]['name'], 'profile')


if __name__ == '__main__':
    unittest.main()

"""Check versioned OpenAPI contracts against the six services' Spring mappings.

This is a static guard, not a substitute for runtime/schema compatibility tests.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SERVICES = ('identity', 'proposal', 'project', 'document', 'report', 'audit')
METHODS = {'get', 'post', 'put', 'patch', 'delete'}
MAPPING = re.compile(r'@(Get|Post|Put|Patch|Delete)Mapping\s*(?:\(([^)]*)\))?')


def normalize(path):
    return re.sub(r'\{[^}]+\}', '{}', path)


def references(value, document):
    errors = []
    if isinstance(value, dict):
        for key, child in value.items():
            if key == '$ref' and isinstance(child, str) and child.startswith('#/'):
                target = document
                try:
                    for part in child[2:].split('/'):
                        target = target[part.replace('~1', '/').replace('~0', '~')]
                except (KeyError, TypeError):
                    errors.append('unresolved reference ' + child)
            errors.extend(references(child, document))
    elif isinstance(value, list):
        for child in value:
            errors.extend(references(child, document))
    return errors


def operations(document):
    errors = references(document, document)
    if not document.get('openapi', '').startswith('3.') or not document.get('info', {}).get('version'):
        errors.append('missing OpenAPI or API version')
    declared = set()
    ids = set()
    for path, item in document.get('paths', {}).items():
        for method, operation in item.items():
            if method not in METHODS:
                continue
            declared.add((method.upper(), normalize(path)))
            op_id = operation.get('operationId')
            if op_id and op_id in ids:
                errors.append('duplicate operationId ' + op_id)
            if op_id:
                ids.add(op_id)
            security = operation.get('security', document.get('security'))
            schemes = document.get('components', {}).get('securitySchemes', {})
            if not security or any(not requirement or not all(name in schemes for name in requirement)
                                   for requirement in security):
                errors.append(method.upper() + ' ' + path + ': authentication not declared')
            parameters = item.get('parameters', []) + operation.get('parameters', [])
            for name in re.findall(r'\{([^}]+)\}', path):
                if not any(p.get('in') == 'path' and p.get('name') == name and p.get('required') is True for p in parameters):
                    errors.append(method.upper() + ' ' + path + ': missing required path parameter ' + name)
            if not operation.get('responses'):
                errors.append(method.upper() + ' ' + path + ': missing responses')
    if not declared:
        errors.append('no operations declared')
    return declared, errors


def controller_operations(root):
    found = set()
    for file in root.rglob('*Controller.java'):
        source = file.read_text(encoding='utf-8')
        match = re.search(r'@RequestMapping\(\s*"([^"]*)"', source)
        prefix = match.group(1) if match else ''
        for mapping in MAPPING.finditer(source):
            method = mapping.group(1).upper()
            paths = re.findall(r'"(/[^" ]*)"', mapping.group(2) or '') or ['']
            for path in paths:
                route = prefix + path
                if not route.startswith(('/api/v1', '/internal/v1')):
                    continue
                marker = '{view:researcher|coordinator|evaluator}'
                variants = [route.replace(marker, view) for view in ('researcher', 'coordinator', 'evaluator')] if marker in route else [route]
                found.update((method, normalize(variant)) for variant in variants)
    return found


def main():
    total_errors = 0
    for service in SERVICES:
        root = ROOT / 'Backend' / (service + '-service')
        contract = root / 'src/main/resources/openapi.json'
        try:
            document = json.loads(contract.read_text(encoding='utf-8'))
            declared, errors = operations(document)
            actual = controller_operations(root / 'src/main/java')
            for method, path in sorted(declared - actual):
                errors.append(f'contract without controller: {method} {path}')
            for method, path in sorted(actual - declared):
                errors.append(f'controller without contract: {method} {path}')
        except (OSError, ValueError, TypeError) as error:
            errors = [f'cannot read contract: {error}']
            declared = set()
        print(f'{service}: {len(declared)} operations, {len(errors)} errors')
        for error in errors:
            print('  ' + error)
        total_errors += len(errors)
    return 1 if total_errors else 0


if __name__ == '__main__':
    sys.exit(main())

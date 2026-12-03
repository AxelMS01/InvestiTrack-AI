#!/usr/bin/env python3
"""Exercise real deployment and rollback in a disposable, database-free Docker project."""
import os
from pathlib import Path
import subprocess
import tempfile
from unittest.mock import patch
import auto_deploy as auto


def command(*args, cwd=None, capture=False):
    result = subprocess.run(args, cwd=cwd, check=True, text=True,
                            stdout=subprocess.PIPE if capture else None)
    return result.stdout.strip() if capture else ''


def main():
    with tempfile.TemporaryDirectory(prefix='investitrack-auto-integration-') as tmp:
        root = Path(tmp)
        origin, source, checkout, state = (root / item for item in ('origin.git', 'source', 'checkout', 'state'))
        state.mkdir()
        command('git', 'init', '--bare', '--initial-branch=deploy/azure', str(origin))
        command('git', 'init', '--initial-branch=deploy/azure', str(source))
        command('git', 'config', 'user.email', 'test@example.invalid', cwd=source)
        command('git', 'config', 'user.name', 'Synthetic test', cwd=source)
        (source / 'front/src').mkdir(parents=True)
        (source / 'front/Dockerfile').write_text(
            'FROM nginx:1.27-alpine\nCOPY src/index.html /usr/share/nginx/html/index.html\n')
        index = source / 'front/src/index.html'
        index.write_text('good original\n')
        (source / 'compose.yml').write_text('''services:
  frontend:
    image: investitrack-autotest-frontend:latest
    healthcheck:
      test: ["CMD-SHELL", "wget -q -O - http://127.0.0.1/ | grep -q good"]
      interval: 2s
      timeout: 2s
      retries: 2
''')
        command('git', 'add', '.', cwd=source)
        command('git', 'commit', '-m', 'baseline', cwd=source)
        command('git', 'remote', 'add', 'origin', str(origin), cwd=source)
        command('git', 'push', '-u', 'origin', 'deploy/azure', cwd=source)
        command('git', 'clone', str(origin), str(checkout))
        compose = ['docker', 'compose', '-p', 'investitrackautotest', '-f', str(checkout / 'compose.yml')]
        command('docker', 'build', '-t', 'investitrack-autotest-frontend:latest', str(checkout / 'front'))
        command(*compose, 'up', '-d', '--no-build')
        try:
            with patch.object(auto, 'REPO', checkout), patch.object(auto, 'STATE', state), \
                 patch.object(auto, 'COMPOSE', compose), \
                 patch.object(auto, 'IMAGE_PREFIX', 'investitrack-autotest-'), \
                 patch.object(auto, 'BUILD_PREFIX', 'investitrack-autotest-build-'), \
                 patch.object(auto, 'verify_ci'), patch.object(auto, 'public_smoke'):
                auto.health('frontend')
                baseline = command('git', 'rev-parse', 'HEAD', cwd=checkout, capture=True)
                index.write_text('broken\n')
                command('git', 'add', 'front/src/index.html', cwd=source)
                command('git', 'commit', '-m', 'unhealthy synthetic version', cwd=source)
                command('git', 'push', cwd=source)
                try:
                    auto.deploy()
                    raise AssertionError('Unhealthy deployment unexpectedly succeeded')
                except RuntimeError as error:
                    if 'Service did not become healthy' not in str(error):
                        raise
                assert command('git', 'rev-parse', 'HEAD', cwd=checkout, capture=True) == baseline
                assert not (state / 'pending.json').exists()
                assert 'good original' in command(*compose, 'exec', '-T', 'frontend',
                                                  'wget', '-q', '-O', '-', 'http://127.0.0.1/', capture=True)
                print('Real unhealthy-container rollback: passed', flush=True)
                index.write_text('good updated\n')
                command('git', 'add', 'front/src/index.html', cwd=source)
                command('git', 'commit', '-m', 'healthy synthetic version', cwd=source)
                command('git', 'push', cwd=source)
                auto.deploy()
                assert command('git', 'rev-parse', 'HEAD', cwd=checkout, capture=True) == command(
                    'git', 'rev-parse', 'HEAD', cwd=source, capture=True)
                assert 'good updated' in command(*compose, 'exec', '-T', 'frontend',
                                                 'wget', '-q', '-O', '-', 'http://127.0.0.1/', capture=True)
                print('Real healthy deployment: passed', flush=True)
        finally:
            command(*compose, 'down', '--remove-orphans')


if __name__ == '__main__':
    if os.environ.get('ALLOW_ISOLATED_AUTODEPLOY_TEST') != '1':
        raise SystemExit('Set ALLOW_ISOLATED_AUTODEPLOY_TEST=1 to run the isolated Docker test.')
    main()

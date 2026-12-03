import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
import auto_deploy as deploy


class SelectionTests(unittest.TestCase):
    def test_missing_posix_lock_fails_before_touching_state_or_deploying(self):
        with patch.object(deploy, 'fcntl', None), patch.object(deploy, 'STATE') as state, \
             patch.object(deploy, 'deploy') as run_deploy:
            with self.assertRaisesRegex(RuntimeError, 'requires POSIX file locking'):
                deploy.main()
        state.mkdir.assert_not_called()
        run_deploy.assert_not_called()

    def test_maps_application_changes_and_ignores_docs(self):
        self.assertEqual(deploy.changed_services([
            'docs/readme.md', 'front/src/App.tsx',
            'Backend/API-gateway/src/main/java/Example.java', 'front/src/Other.tsx',
        ]), ['api-gateway', 'frontend'])

    def test_requires_review_for_migrations_and_infrastructure(self):
        for path in ('docker-compose.yml', 'infra/keycloak/setup.py',
                     'Backend/identity-service/src/main/resources/db/migration/V6__change.sql',
                     'Backend/API-gateway/Dockerfile', 'front/default.conf',
                     'Backend/identity-service/src/main/resources/application.properties'):
            with self.subTest(path=path), self.assertRaises(ValueError):
                deploy.changed_services([path])


class CheckTests(unittest.TestCase):
    def check(self, **changes):
        check = {'id': 1, 'name': 'investitrack-ci', 'head_sha': 'abc',
                 'status': 'completed', 'conclusion': 'success',
                 'app': {'slug': 'github-actions'}}
        check.update(changes)
        return check

    def test_requires_successful_matching_check_from_actions(self):
        self.assertTrue(deploy.ci_passed({'total_count': 1, 'check_runs': [self.check()]}, 'abc'))
        for change in ({'head_sha': 'other'}, {'status': 'in_progress'},
                       {'conclusion': 'failure'}, {'app': {'slug': 'other'}}):
            self.assertFalse(deploy.ci_passed({'total_count': 1, 'check_runs': [self.check(**change)]}, 'abc'))

    def test_newer_failed_attempt_supersedes_success(self):
        checks = [self.check(), self.check(id=2, conclusion='failure')]
        self.assertFalse(deploy.ci_passed({'total_count': 2, 'check_runs': checks}, 'abc'))
        self.assertFalse(deploy.ci_passed({'total_count': 101, 'check_runs': checks}, 'abc'))

    @patch.object(deploy, 'verify_ci', side_effect=RuntimeError('check failed'))
    @patch.object(deploy, 'run')
    def test_failed_ci_never_deploys(self, run, _verify):
        def respond(args, **kwargs):
            if args[:3] == ['git', 'branch', '--show-current']:
                return 'deploy/azure\n'
            if args[:2] == ['git', 'status']:
                return ''
            if args[:3] == ['git', 'rev-parse', 'HEAD']:
                return 'old\n'
            if args[:3] == ['git', 'rev-parse', 'FETCH_HEAD']:
                return 'new\n'
            return ''
        run.side_effect = respond
        with patch.object(deploy, 'STATE') as state:
            (state / 'pending.json').exists.return_value = False
            with self.assertRaisesRegex(RuntimeError, 'check failed'):
                deploy.deploy()
        self.assertFalse(any(call.args[0][:2] in (['docker', 'tag'], ['git', 'merge'])
                             for call in run.call_args_list))

    def test_failed_health_restores_original_image_without_merging(self):
        calls = []
        def fake_run(args, **kwargs):
            calls.append(args)
            if args[:3] == ['git', 'branch', '--show-current']:
                return 'deploy/azure\n'
            if args[:2] == ['git', 'status']:
                return ''
            if args[:3] == ['git', 'rev-parse', 'HEAD']:
                return 'old\n'
            if args[:3] == ['git', 'rev-parse', 'FETCH_HEAD']:
                return 'new\n'
            if args[:3] == ['git', 'diff', '--no-renames']:
                return 'front/src/App.tsx\n'
            if args[:3] == ['docker', 'image', 'inspect']:
                return 'sha256:previous\n'
            return ''

        with tempfile.TemporaryDirectory() as tmp, \
             patch.object(deploy, 'STATE', Path(tmp)), \
             patch.object(deploy.shutil, 'disk_usage', return_value=SimpleNamespace(free=20 * 1024**3)), \
             patch.object(deploy, 'run', side_effect=fake_run), \
             patch.object(deploy, 'verify_ci'), \
             patch.object(deploy.subprocess, 'run'), \
             patch.object(deploy, 'recreate', side_effect=[RuntimeError('unhealthy'), None]) as recreate, \
             patch.object(deploy, 'public_smoke'):
            with self.assertRaisesRegex(RuntimeError, 'unhealthy'):
                deploy.deploy()
            self.assertFalse((Path(tmp) / 'pending.json').exists())
        self.assertEqual(recreate.call_count, 2)
        self.assertIn(['docker', 'tag', 'sha256:previous', 'investitrack-frontend:latest'], calls)
        self.assertFalse(any(args[:2] == ['git', 'merge'] for args in calls))

    def test_success_recreates_then_advances_revision(self):
        calls = []
        def fake_run(args, **kwargs):
            calls.append(args)
            if args[:3] == ['git', 'branch', '--show-current']:
                return 'deploy/azure\n'
            if args[:2] == ['git', 'status']:
                return ''
            if args[:3] == ['git', 'rev-parse', 'HEAD']:
                return 'old\n'
            if args[:3] == ['git', 'rev-parse', 'FETCH_HEAD']:
                return 'new\n'
            if args[:3] == ['git', 'diff', '--no-renames']:
                return 'front/src/App.tsx\n'
            if args[:3] == ['docker', 'image', 'inspect']:
                return 'sha256:previous\n'
            return ''
        def recreate(service):
            calls.append(['recreate', service])
        with tempfile.TemporaryDirectory() as tmp, \
             patch.object(deploy, 'STATE', Path(tmp)), \
             patch.object(deploy.shutil, 'disk_usage', return_value=SimpleNamespace(free=20 * 1024**3)), \
             patch.object(deploy, 'run', side_effect=fake_run), \
             patch.object(deploy, 'verify_ci'), \
             patch.object(deploy.subprocess, 'run'), \
             patch.object(deploy, 'recreate', side_effect=recreate), \
             patch.object(deploy, 'public_smoke'):
            deploy.deploy()
            self.assertFalse((Path(tmp) / 'pending.json').exists())
        self.assertLess(calls.index(['recreate', 'frontend']), calls.index(['git', 'merge', '--ff-only', 'new']))


if __name__ == '__main__':
    unittest.main()

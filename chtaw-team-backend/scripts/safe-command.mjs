import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import safety from './test-safety.cjs';
const backend = fileURLToPath(new URL('..', import.meta.url));
const frontend = fileURLToPath(new URL('../../chtaw-team-pwa', import.meta.url));
const showcase = fileURLToPath(new URL('../..', import.meta.url));
const commands = {
  'showcase:test': [showcase, ['node_modules/vitest/vitest.mjs', 'run']],
  'backend:test': [backend, ['node_modules/jest/bin/jest.js', '--runInBand']],
  'backend:build': [backend, ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.build.json']],
  'backend:typecheck': [backend, ['node_modules/typescript/bin/tsc', '--noEmit']],
  'backend:polls:lint': [backend, ['node_modules/eslint/bin/eslint.js', 'src/polls', 'src/common/presenters.ts', 'src/realtime/realtime.module.ts', 'src/app.module.ts', 'test/poll-privacy.spec.ts', 'test/poll-results.integration.ts', 'test/shared-sessions.integration.ts', 'test/calendar-phase.spec.ts', 'test/session-calendar.integration.ts']],
  'backend:lint': [backend, ['node_modules/eslint/bin/eslint.js', 'src', 'test', 'prisma/seed.ts']],
  'backend:prisma-generate': [backend, ['node_modules/prisma/build/index.js', 'generate']],
  'backend:prisma-validate': [backend, ['node_modules/prisma/build/index.js', 'validate']],
  'pwa:test': [frontend, ['node_modules/vitest/vitest.mjs', 'run']],
  'pwa:polls:lint': [frontend, ['node_modules/eslint/bin/eslint.js', 'src/components/polls', 'src/components/admin/poll-vote-results.tsx', 'src/components/admin/polls-table.tsx', 'src/components/admin/attendance-panel.tsx', 'src/components/chat/chat-screen.tsx', 'src/components/chat/session-publishing.ui.test.tsx', 'src/components/chat/shared-poll.ui.test.tsx', 'src/components/delete-content.ui.test.tsx', 'src/services/poll-results.service.ts', 'src/features/poll-statistics.ts', 'src/features/poll-statistics.test.ts', 'src/lib/poll-experience-copy.ts', 'src/lib/i18n.ts', 'src/components/personal-calendar.tsx', 'src/hooks/use-personal-calendar.ts', 'src/features/calendar-day-entries.ts']],
  'pwa:lint': [frontend, ['node_modules/eslint/bin/eslint.js', 'src']],
  'pwa:typecheck': [frontend, ['node_modules/typescript/bin/tsc', '--noEmit']],
  'pwa:analytics:preview': [frontend, ['node_modules/next/dist/bin/next', 'dev', '--hostname', '127.0.0.1', '--port', '3016']],
  'pwa:analytics:browser': [frontend, ['node_modules/@playwright/test/cli.js', 'test', '--config', 'playwright.analytics.config.ts']],
  'pwa:release:browser': [frontend, ['node_modules/@playwright/test/cli.js', 'test', '--config', 'playwright.release.config.ts']],
  'pwa:tables:browser': [frontend, ['node_modules/@playwright/test/cli.js', 'test', '--config', 'playwright.tables.config.ts']],
  'pwa:bulk:browser': [frontend, ['node_modules/@playwright/test/cli.js', 'test', '--config', 'playwright.bulk-selection.config.ts']],
  'pwa:tables:production': [frontend, ['node_modules/@playwright/test/cli.js', 'test', '--config', 'playwright.tables.production.config.ts']],
  'pwa:polls:ui': [frontend, ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.ui.config.ts', '--maxWorkers', '1', 'src/components/polls', 'src/components/admin/polls.ui.test.tsx', 'src/components/chat/session-publishing.ui.test.tsx', 'src/components/chat/shared-poll.ui.test.tsx', 'src/components/delete-content.ui.test.tsx']],
  'pwa:ui': [frontend, ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.ui.config.ts', '--maxWorkers', '1']],
  'pwa:calendar:ui': [frontend, ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.ui.config.ts', '--maxWorkers', '1', 'src/components/admin/admin-calendar.ui.test.tsx', 'src/components/student-sections.ui.test.tsx', 'src/components/student-month-calendar.ui.test.tsx']],
  'pwa:student-calendar:browser': [frontend, ['node_modules/@playwright/test/cli.js', 'test', '--config', 'playwright.student-calendar.config.ts']],
  'pwa:student-calendar:keyboard': [frontend, ['node_modules/@playwright/test/cli.js', 'test', '--config', 'playwright.student-keyboard.config.ts']],
  'pwa:calendar:browser': [frontend, ['node_modules/@playwright/test/cli.js', 'test', '--config', 'playwright.personal-calendar.config.ts']],
  'pwa:attendance:ui': [frontend, ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.ui.config.ts', '--maxWorkers', '1', 'src/components/student-space.ui.test.tsx', 'src/components/student-attendance.ui.test.tsx']],
  'pwa:attendance:browser': [frontend, ['node_modules/@playwright/test/cli.js', 'test', '--config', 'playwright.student-attendance.config.ts']],
  'pwa:messaging:ui': [frontend, ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.ui.config.ts', '--maxWorkers', '1', 'src/components/chat']],
  'pwa:messaging:browser': [frontend, ['node_modules/@playwright/test/cli.js', 'test', '--config', 'playwright.messaging.config.ts']],
  'pwa:build': [frontend, ['node_modules/next/dist/bin/next', 'build']],
  'pwa:browser': [frontend, ['node_modules/@playwright/test/cli.js', 'test']],
};
const mode = process.argv[2];
if (!commands[mode]) throw Error('Unknown safe command.');
const [cwd, args] = commands[mode];
const env = safety.makeTestEnvironment();
if (mode === 'pwa:build') {
  env.NODE_ENV = 'production';
  // Build-only reserved domain: never embed a real deployment destination.
  env.NEXT_PUBLIC_API_URL = 'https://api.example.invalid/api/v1';
  env.NEXT_PUBLIC_SOCKET_URL = 'https://api.example.invalid';
}
if (mode === 'pwa:analytics:preview') {
  env.NEXT_PUBLIC_API_URL = 'http://127.0.0.1:3102/api/v1';
  env.NEXT_PUBLIC_SOCKET_URL = 'http://127.0.0.1:3102';
}
const child = spawn(process.execPath, args, { cwd, env, stdio: 'inherit' });
child.on('error', () => { console.error('Safe command could not start.'); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });

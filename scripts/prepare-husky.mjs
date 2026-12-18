import { existsSync } from 'node:fs';
if (existsSync('.git')) {
  console.log('Git hooks can be initialized by husky after repository initialization');
}

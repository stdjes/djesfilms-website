// For when the password or phone is lost. It needs access to this computer.
import { db, audit } from '../lib/db.js';
import { setupCode } from '../lib/auth.js';
db.exec('DELETE FROM admin; DELETE FROM sessions;');
audit('this computer', 'login reset');
setupCode();
console.log('Login cleared. Open /admin and use the code in data/setup-code.txt to choose a new password.');

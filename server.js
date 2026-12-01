import Database from 'better-sqlite3';
import createApp from './app';

const db = new Database('./clients.db');
const app = createApp(db);

const closeDb = () => db.close();
process.on('SIGTERM', closeDb);
process.on('SIGINT', closeDb);

app.listen(3001);
console.log('app running on port ', 3001);

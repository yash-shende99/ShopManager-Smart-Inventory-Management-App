import 'dotenv/config';
import { connectDatabase } from './controllers/dbController.js';
import app from './app.js';

const port = process.env.PORT || 3000;
await connectDatabase();
app.listen(port, () => console.log(`server listening on port ${port}`));

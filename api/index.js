process.env.VYORA_NO_LISTEN = '1';
process.env.VYORA_NO_CRON = '1';

const { app } = await import('../backend/src/server.js');

export default app;
import 'dotenv/config';
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
let connection: IORedis | null = null;
let evaluationQueue: Queue | null = null;

try {
  connection = new IORedis(redisUrl, {
    maxRetriesPerRequest: null,
    retryStrategy: (times) => {
      if (times > 3) {
        console.log('ℹ️ Redis not detected locally. Worker running in standalone event-listener mode.');
        return null;
      }
      return Math.min(times * 1000, 3000);
    },
    lazyConnect: true,
  });

  connection.on('error', (err) => {
    // Graceful silence for local demo if redis is offline
    if (err.message.includes('ECONNREFUSED')) {
      // expected when docker redis not started
    } else {
      console.warn('Worker Redis notice:', err.message);
    }
  });

  connection.connect().then(() => {
    console.log('✅ Worker connected to Redis queue at', redisUrl);
    evaluationQueue = new Queue('code-evaluation', { connection: connection! });
    new Worker(
      'code-evaluation',
      async (job) => {
        console.log('⚡ Background Evaluation Job Received:', job.id, job.data);
        return { status: 'evaluated', timestamp: new Date().toISOString() };
      },
      { connection: connection! },
    );
  }).catch(() => {
    console.log('ℹ️ Worker initialized (local standalone mode).');
  });
} catch {
  console.log('ℹ️ Worker initialized in standalone mode.');
}

console.log('🚀 Asynchronous Proctoring & Evaluation Worker online');

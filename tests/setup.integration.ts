import { config as dotenv } from 'dotenv';
dotenv({ path: '.env', quiet: true });
const redis = new URL(process.env.TEST_REDIS_URL ?? process.env.REDIS_URL!);
if (!process.env.TEST_REDIS_URL) redis.pathname = '/1';
if (!/^\/(?:[1-9]|1[0-5])$/.test(redis.pathname))
  throw new Error('Integration tests require a separate Redis database numbered 1–15.');
process.env.REDIS_URL = redis.toString();

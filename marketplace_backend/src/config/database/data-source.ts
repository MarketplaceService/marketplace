import { existsSync } from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { DataSource } from 'typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';
import { buildPgSsl } from './pg-ssl';

const envPath =
  process.env.NODE_ENV === 'production' ? '.env.prod' : '.env.dev';
if (existsSync(envPath)) {
  dotenv.config({ path: envPath });
}

const isCompiledJs = __filename.endsWith('.js');
const rootDir = path.resolve(__dirname, '../..');

export default new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT || '5432', 10),
  username: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: buildPgSsl(process.env.DB_SSL, process.env.DB_SSL_CA),
  entities: [
    path.join(rootDir, isCompiledJs ? '**/*.entity.js' : '**/*.entity.ts'),
  ],
  migrations: [
    path.join(rootDir, isCompiledJs ? 'migrations/*.js' : 'migrations/*.ts'),
  ],
  synchronize: false,
  namingStrategy: new SnakeNamingStrategy(),
  logging: process.env.NODE_ENV !== 'production',
});

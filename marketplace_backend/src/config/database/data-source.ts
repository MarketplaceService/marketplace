import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';
import { buildPgSsl } from './pg-ssl';

dotenv.config({
  path: process.env.NODE_ENV === 'production' ? '.env.prod' : '.env.dev',
});

export default new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT || '5432', 10),
  username: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  // Chạy migration hoặc seed vào DB cloud: NODE_ENV=production đọc .env.prod, đặt DB_SSL=true ở đó
  ssl: buildPgSsl(process.env.DB_SSL, process.env.DB_SSL_CA),
  entities: ['src/**/*.entity.ts'],
  migrations: ['src/migrations/*.ts'],
  synchronize: false,
  namingStrategy: new SnakeNamingStrategy(),
  logging: true,
});

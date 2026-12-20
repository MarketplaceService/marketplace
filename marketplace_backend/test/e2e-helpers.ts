import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Logger } from 'nestjs-pino';
import { AppModule } from 'src/app.module';
import { setUpApp } from 'src/bootstrap/setup-app';
import { DataSource } from 'typeorm';
import { v7 as uuidv7 } from 'uuid';

export interface E2EContext {
  app: NestExpressApplication;
  dataSource: DataSource;
  close: () => Promise<void>;
}

export async function createE2EApp(): Promise<E2EContext> {
  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleFixture.createNestApplication<NestExpressApplication>();
  const logger = app.get(Logger);
  const config = app.get(ConfigService);
  app.useLogger(logger);
  setUpApp(app, logger, config);
  await app.init();

  const dataSource = app.get(DataSource);

  return {
    app,
    dataSource,
    close: async () => {
      await app.close();
    },
  };
}

export async function createTestUserWithSession(
  dataSource: DataSource,
  input: {
    name: string;
    email: string;
    role: 'customer' | 'provider' | 'admin' | 'unregistered';
    phone?: string;
  },
): Promise<{ userId: string; token: string }> {
  const userId = uuidv7();
  const sessionId = uuidv7();
  const token = `e2e-token-${uuidv7()}`;
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await dataSource.query(
    `INSERT INTO "user" ("id", "name", "email", "email_verified", "role", "phone")
     VALUES ($1, $2, $3, true, $4, $5)`,
    [userId, input.name, input.email, input.role, input.phone ?? '0900000099'],
  );

  await dataSource.query(
    `INSERT INTO "session" ("id", "user_id", "token", "expires_at")
     VALUES ($1, $2, $3, $4)`,
    [sessionId, userId, token, expiresAt],
  );

  return { userId, token };
}

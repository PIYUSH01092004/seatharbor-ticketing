import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { PrismaClient } from '../../generated/prisma/client.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly pool: pg.Pool;

  constructor(configService: ConfigService) {
    const connectionString =
      configService.get<string>('DATABASE_URL') ??
      process.env.DATABASE_URL ??
      'postgresql://seatharbor:seatharbor_dev_password@localhost:5432/seatharbor?schema=public';

    const pool = new pg.Pool({
      connectionString,
      max: Number(configService.get<string>('DB_POOL_MAX') ?? 20),
    });
    const adapter = new PrismaPg(pool);
    super({ adapter });
    this.pool = pool;
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    await this.pool.end();
  }

  async checkReadiness(): Promise<boolean> {
    await this.$queryRaw`SELECT 1`;
    return true;
  }
}

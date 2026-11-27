import { Injectable } from '@nestjs/common';
import { HealthResponse } from '@medislot/shared';
import { DataSource } from 'typeorm';

@Injectable()
export class AppService {
  constructor(private readonly dataSource: DataSource) {}

  async getHealth(): Promise<HealthResponse> {
    let database: 'connected' | 'disconnected' = 'disconnected';
    try {
      await this.dataSource.query('SELECT 1');
      database = 'connected';
    } catch {
      database = 'disconnected';
    }

    return {
      status: database === 'connected' ? 'ok' : 'degraded',
      service: 'medislot-api',
      database,
      timestamp: new Date().toISOString(),
    };
  }
}

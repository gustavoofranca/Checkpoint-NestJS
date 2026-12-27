import { get, type Server } from 'node:http';
import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testConfig } from '../../test/support/test-config';
import { ConfigModule } from '../config/config.module';
import { PrismaModule } from './prisma.module';
import { PrismaService } from './prisma.service';

const started = Promise.withResolvers<undefined>();
const release = Promise.withResolvers<undefined>();

// A request that is still being handled when the process is told to stop.
@Controller('held')
class HeldController {
  @Get()
  async hold(): Promise<void> {
    started.resolve(undefined);
    await release.promise;
  }
}

// Without an agent the request asks for "Connection: close", so the server has no idle keep-alive
// connection to wait for.
function statusOf(url: string): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    get(url, { agent: false }, (response) => {
      response.resume();
      response.on('end', () => {
        resolve(response.statusCode);
      });
    }).on('error', reject);
  });
}

describe('PrismaService shutdown', () => {
  let app: INestApplication<Server> | undefined;

  afterEach(async () => {
    release.resolve(undefined);
    await app?.close();
  });

  it('stays connected until the HTTP server has answered the requests in flight', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot(testConfig()), PrismaModule],
      controllers: [HeldController],
    }).compile();
    app = moduleRef.createNestApplication<INestApplication<Server>>({ logger: false });
    await app.listen(0, '127.0.0.1');
    const server = app.getHttpServer();
    const disconnect = vi.spyOn(app.get(PrismaService), '$disconnect');
    const status = statusOf(`${await app.getUrl()}/held`);
    await started.promise;

    const closing = app.close();
    // The server stops listening after the onModuleDestroy hooks have run.
    await vi.waitFor(() => {
      expect(server.listening).toBe(false);
    });
    expect(disconnect).not.toHaveBeenCalled();

    release.resolve(undefined);
    await expect(status).resolves.toBe(200);
    await closing;
    expect(disconnect).toHaveBeenCalledOnce();
  });
});

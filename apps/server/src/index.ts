import Fastify from 'fastify';
import { PROJECT_ROOT, SERVER_HOST, SERVER_PORT, SQLITE_DB_PATH } from './config.ts';
import { openStudioDatabase } from './persistence/database.ts';
import { StudioRepository } from './persistence/studioRepository.ts';
import { StudioOrchestrator } from './application/studioOrchestrator.ts';
import { registerHttpRoutes, STUDIO_FASTIFY_OPTIONS } from './transport/httpRoutes.ts';
import { registerStaticWebAssets } from './transport/staticWebAssets.ts';
import { WsHub } from './transport/wsHub.ts';

async function bootstrap(): Promise<void> {
  const db = openStudioDatabase(SQLITE_DB_PATH);
  const repo = new StudioRepository(db);
  const orchestrator = new StudioOrchestrator({
    repo,
    defaultWorkspacePath: PROJECT_ROOT,
  });

  const app = Fastify(STUDIO_FASTIFY_OPTIONS);
  registerHttpRoutes(app, orchestrator);
  const servingBuiltWeb = registerStaticWebAssets(app);

  await app.ready();
  const wsHub = new WsHub(app.server, () => orchestrator.getSnapshot());
  const unsubscribe = orchestrator.subscribe((msg) => wsHub.broadcast(msg));

  const pulseInterval = setInterval(() => {
    orchestrator.refreshPulsesOnly();
  }, 8000);

  const gracefulExit = async (): Promise<void> => {
    clearInterval(pulseInterval);
    unsubscribe();
    wsHub.close();
    await orchestrator.shutdown();
    await app.close();
    db.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void gracefulExit());
  process.on('SIGTERM', () => void gracefulExit());

  await app.listen({ host: SERVER_HOST, port: SERVER_PORT });
  console.log(
    `[Agent Studio 3D Server] Listening strictly on http://${SERVER_HOST}:${SERVER_PORT}${
      servingBuiltWeb ? ' (serving production web UI)' : ' (API/WS mode)'
    }`,
  );
}

void bootstrap();

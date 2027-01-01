import Fastify from 'fastify';
import { PROJECT_ROOT, SERVER_HOST, SERVER_PORT, SQLITE_DB_PATH } from './config.ts';
import { openStudioDatabase } from './persistence/database.ts';
import { StudioRepository } from './persistence/studioRepository.ts';
import { StudioOrchestrator } from './application/studioOrchestrator.ts';
import { registerHttpRoutes, STUDIO_FASTIFY_OPTIONS } from './transport/httpRoutes.ts';
import { registerStaticWebAssets } from './transport/staticWebAssets.ts';
import { WsHub } from './transport/wsHub.ts';
import { AutoExitController } from './process/autoExitController.ts';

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
  let shuttingDown = false;
  let autoExit: AutoExitController | null = null;
  let wsHub: WsHub;

  const pulseInterval = setInterval(() => {
    orchestrator.refreshPulsesOnly();
  }, 8000);

  let unsubscribe: () => void = () => {};

  const gracefulExit = async (): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    autoExit?.dispose();
    clearInterval(pulseInterval);
    unsubscribe();
    wsHub.close();
    await orchestrator.shutdown();
    await app.close();
    db.close();
    process.exit(0);
  };

  autoExit = new AutoExitController({
    enabled: process.env['AGENT_STUDIO_AUTO_EXIT_ON_CLOSE'] === '1',
    graceMs: 4000,
    initialConnectTimeoutMs: 90_000,
    onExit: () => void gracefulExit(),
  });

  wsHub = new WsHub(
    app.server,
    () => orchestrator.getSnapshot(),
    (clientCount) => autoExit?.handleClientCountChanged(clientCount),
  );
  unsubscribe = orchestrator.subscribe((msg) => wsHub.broadcast(msg));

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

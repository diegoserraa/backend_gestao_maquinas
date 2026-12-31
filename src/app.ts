import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import multer from "multer";
import pinoHttp from "pino-http";
import { router } from "./routes";
import { authRoutes } from "./routes/auth.routes";
import { authMiddleware } from "./middlewares/authMiddleware";
import { dispositivoRoutes } from "./routes/dispositivo.routes";
import { contatoSitePublicoRoutes } from "./routes/contatoSitePublico.routes";
import { carregarPerfil } from "./middlewares/permissao";
import { apiLimiter, loginLimiter } from "./middlewares/rateLimitMiddleware";
import { logger } from "./config/logger";

const app = express();

// A API roda atrás de um reverse proxy (Caddy/Render) — sem isso o Express
// não confia no X-Forwarded-For, e o express-rate-limit (que usa o IP real
// pra identificar cada usuário) rejeita a requisição em vez de aplicar o limite.
app.set("trust proxy", 1);

// Headers de segurança padrão (proteção contra clickjacking, MIME
// sniffing, etc.) — antes não tinha nenhum.
app.use(helmet());

app.use(
  cors({
    origin:["https://frontend-gestao-maquinas.vercel.app","https://mymaq360.zdmsolutions.com.br","http://localhost:4173",
      "http://localhost:5173",
      // site institucional (zdmsolutions.com.br) — só chama o /contato-site
      // público abaixo, mas o CORS é por origem, não por rota: precisa
      // liberar aqui mesmo não dando token nenhum pra esse domínio.
      "https://zdmsolutions.com.br", "https://www.zdmsolutions.com.br",
      "http://localhost:5174"],
    // o total das listagens paginadas vai neste cabeçalho
    exposedHeaders: ["X-Total-Count"],
  })
);

// limite padrão do express é 100kb — pequeno demais pro corpo de /epi/entregas,
// que carrega duas imagens em base64 (assinatura até ~300KB + foto de
// identidade até ~1MB, conforme os tetos em epiEntregaCriarSchema). 2mb dá
// margem confortável sem chegar perto do teto de 15MB de upload de arquivo
// binário (multer), que é um caminho totalmente separado deste.
app.use(express.json({ limit: "2mb" }));

// log de toda requisição (método, rota, status, tempo de resposta) — não
// existia nenhuma visão disso antes. Por padrão o pino-http despeja todo
// header de req/res (inclusive os do helmet) em cada linha — enxugado
// aqui pro que realmente importa no dia a dia.
app.use(
  pinoHttp({
    logger,
    autoLogging: {
      ignore: (req) => req.url === "/health",
    },
    customLogLevel: (_req, res, err) => {
      if (err || res.statusCode >= 500) return "error";
      if (res.statusCode >= 400) return "warn";
      return "info";
    },
    serializers: {
      req(req) {
        return { method: req.method, url: req.url };
      },
      res(res) {
        return { statusCode: res.statusCode };
      },
    },
  })
);

// health-check simples pra monitoramento externo (UptimeRobot etc.) —
// antes não existia nenhuma forma de saber "o servidor está de pé?"
// sem chamar uma rota de negócio.
app.get("/health", (_req, res) => res.json({ status: "ok" }));

// limite geral pra API inteira, antes de qualquer rota
app.use(apiLimiter);

// rotas públicas (sem token): login, e o resgate de pareamento que o
// próprio ESP32 chama antes de saber qualquer coisa do sistema. Tudo
// abaixo de authMiddleware exige token válido.
app.use("/auth", loginLimiter, authRoutes);
app.use("/dispositivos", dispositivoRoutes);
app.use("/contato-site", contatoSitePublicoRoutes);

app.use(authMiddleware);

// depois do token válido: carrega o perfil (cache em memória), barra usuário
// desativado/apagado na hora e disponibiliza req.permissoes pras rotas.
app.use(carregarPerfil);

app.use(router);

// rota que não existe — sem isso o Express respondia com a página padrão
// em HTML ("Cannot GET /...") em vez de JSON, inconsistente com o resto da API
app.use((_req: Request, res: Response) => {
  res.status(404).json({ message: "Rota não encontrada" });
});

// Handler de erro global — vários controllers não tratam erro (ex.:
// buscarPorId de vários recursos), e sem isso o Express devolve a página
// de erro padrão em HTML com o stack trace completo (caminho de arquivo,
// linha) exposto pra qualquer cliente. Express 5 encaminha rejeições de
// handlers async pra cá automaticamente, então isso cobre a aplicação
// inteira sem precisar de try/catch em cada controller.
app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  req.log?.error({ err }, "erro não tratado");

  if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({
      message: "Arquivo muito grande. O limite é de 15MB.",
    });
  }

  // corpo da requisição (JSON) maior que o limite do express.json() acima —
  // sem isso a mensagem crua em inglês do body-parser ("request entity too
  // large") chegava direto pro usuário
  if (err.type === "entity.too.large") {
    return res.status(413).json({
      message: "Dados grandes demais para enviar de uma vez. Tente novamente.",
    });
  }

  res.status(err.status ?? 400).json({
    message: err.message || "Erro interno",
  });
});

export { app };
import dotenv from "dotenv";
import { Pool } from "pg";
import { logger } from "../config/logger";

dotenv.config();

// Supabase exige SSL; um Postgres próprio (ex.: container na VM) normalmente
// não tem SSL configurado e rejeita a negociação — por isso isso é uma flag,
// não um valor fixo.
const sslDesativado = process.env.DB_SSL_DISABLED === "true";

export const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: sslDesativado ? false : {
        rejectUnauthorized: false
    },
    options: "-c timezone=America/Sao_Paulo",
    // sem isso o pg usa o padrão de 10 — sob carga (vários usuários ao mesmo tempo, cada
    // request faz várias idas ao banco) a fila de requisições esperando uma conexão livre
    // vira o maior gargalo de latência (confirmado em teste de carga k6 em 2026-12-27).
    // ATENÇÃO: a DATABASE_URL atual aponta pro Session Pooler do Supabase, que tem um teto
    // PRÓPRIO de conexões simultâneas (pool_size, hoje 15 nesse projeto) — subir este `max`
    // acima do teto do Supabase não ajuda, só troca "fila no Node" por erro 500 de verdade
    // (EMAXCONNSESSION), confirmado no teste de carga. Deixar sempre uma margem abaixo dele
    // pra sobrar espaço pra scripts/migrations que abrem conexão à parte.
    max: Number(process.env.DB_POOL_MAX) || 12,
    // sem timeout, uma requisição que não consegue conexão fica pendurada pra sempre em vez
    // de falhar rápido com um erro claro.
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
});

// Sem este ouvinte, uma conexão ociosa que o banco derruba (rede, reinício do Supabase)
// emite um evento "error" sem tratamento e derruba o processo inteiro do servidor.
// O pool descarta a conexão ruim sozinho e abre outra na próxima consulta.
pool.on("error", (erro) => {
    logger.error({ err: erro }, "conexão ociosa com o banco foi derrubada");
});

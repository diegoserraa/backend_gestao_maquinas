import { pool } from "../database/connection";

interface LinhaConformidade {
    colaborador_id: number;
    colaborador_nome: string;
    matricula: string | null;
    foto_url: string | null;
    grupo_id: number;
    grupo_nome: string;
    tipo_id: number;
    tipo_nome: string;
    status: "ok" | "vencido" | "faltando";
}

export class EpiConformidadeRepository {

    /**
     * Uma linha por (colaborador × tipo exigido pelo grupo dele). `status`:
     *  - "faltando": nunca recebeu esse tipo (ou só tem entrega cancelada)
     *  - "vencido": recebeu, mas a troca já passou (proxima_troca_em < hoje)
     *  - "ok": recebeu e está em dia (ou o tipo não tem vida útil configurada)
     * Só considera colaborador ATIVO com GRUPO ATIVO — inativo não entra na
     * conta de conformidade (não faz sentido cobrar EPI de quem não trabalha
     * mais aqui).
     */
    async buscar(empresaId: string, colaboradorId: number | null = null): Promise<LinhaConformidade[]> {
        const { rows } = await pool.query(
            `
            WITH exigencias AS (
                SELECT c.id AS colaborador_id, c.nome AS colaborador_nome, c.matricula, c.foto_url,
                       g.id AS grupo_id, g.nome AS grupo_nome,
                       t.id AS tipo_id, t.nome AS tipo_nome
                  FROM colaboradores c
                  JOIN epi_grupos g ON g.id = c.grupo_id AND g.empresa_id = c.empresa_id
                  JOIN epi_grupo_tipos gt ON gt.grupo_id = g.id
                  JOIN epi_tipos t ON t.id = gt.tipo_id
                 WHERE c.empresa_id = $1
                   AND c.ativo
                   AND g.ativo
                   AND ($2::int IS NULL OR c.id = $2)
            ),
            ultimos_itens AS (
                SELECT DISTINCT ON (e.colaborador_id, i.tipo_id)
                       e.colaborador_id, i.tipo_id, i.proxima_troca_em
                  FROM epi_entrega_itens i
                  JOIN epi_entregas e ON e.id = i.entrega_id
                 WHERE i.cancelada_em IS NULL AND e.empresa_id = $1
                 ORDER BY e.colaborador_id, i.tipo_id, i.criado_em DESC
            )
            SELECT ex.colaborador_id, ex.colaborador_nome, ex.matricula, ex.foto_url, ex.grupo_id, ex.grupo_nome,
                   ex.tipo_id, ex.tipo_nome,
                   CASE
                       WHEN ui.tipo_id IS NULL THEN 'faltando'
                       WHEN ui.proxima_troca_em IS NOT NULL AND ui.proxima_troca_em < CURRENT_DATE THEN 'vencido'
                       ELSE 'ok'
                   END AS status
              FROM exigencias ex
              LEFT JOIN ultimos_itens ui ON ui.colaborador_id = ex.colaborador_id AND ui.tipo_id = ex.tipo_id
             ORDER BY ex.colaborador_nome, ex.tipo_nome
            `,
            [empresaId, colaboradorId]
        );
        return rows;
    }
}

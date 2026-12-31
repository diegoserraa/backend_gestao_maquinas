import bcrypt from "bcrypt";
import { UsuarioRepository } from "../repositories/UsuarioRepository";
import { logger } from "../config/logger";
import { permissaoService } from "./PermissaoService";
import { invalido } from "../utils/erros";
import { gerarToken } from "../utils/token";
import { EmpresaAdminRepository } from "../repositories/EmpresaAdminRepository";

// hash fixo (sem senha real por trás) só pra gastar o mesmo tempo de CPU
// que um bcrypt.compare de verdade gastaria — sem isso, e-mail inexistente
// respondia bem mais rápido que senha errada, e esse tempo de resposta
// por si só já dizia pra um atacante quais e-mails existem no sistema.
const HASH_FICTICIO = "$2b$10$CwTycUXWue0Thq9StjUM0uJ8Y0/6GVLXW9qfP/RFP0J0q9ZzCt3Gy";

export class AuthService {

    private repo = new UsuarioRepository();
    private empresas = new EmpresaAdminRepository();

    async login(email: string, senha: string) {

        // nunca loga a senha em si — só o e-mail e o resultado. Dá pra
        // notar um padrão de tentativa de invasão numa conta específica.
        const user = await this.repo.buscarPorEmail(email);

        if (!user) {
            await bcrypt.compare(senha, HASH_FICTICIO);
            logger.warn({ email }, "login falhou: usuário não existe");
            throw new Error("Usuário ou senha inválidos");
        }

        const senhaOk = await bcrypt.compare(senha, user.senha);

        if (!senhaOk) {
            logger.warn({ email, userId: user.id }, "login falhou: senha incorreta");
            throw new Error("Usuário ou senha inválidos");
        }

        if (user.ativo === false) {
            logger.warn({ email, userId: user.id }, "login recusado: usuário inativo");
            throw invalido("Usuário inativo. Fale com o gestor da sua empresa.");
        }

        // situação da empresa e permissões não dependem uma da outra: busca as duas em paralelo
        // em vez de em série (cada uma é uma ida a mais no banco, que no remoto pesa no login).
        const [empresa, perfil] = await Promise.all([
            this.empresas.situacao(user.empresa_id as string),
            permissaoService.perfil(user.id as number),
        ]);

        // empresa inativada pelo dono do sistema: ninguém dela entra (depois de conferir a senha, para não revelar nada)
        if (!empresa || !empresa.ativo) {
            logger.warn({ email, userId: user.id, empresaId: user.empresa_id }, "login recusado: empresa inativa");
            throw invalido("Empresa inativa. Fale com o suporte.");
        }

        // é só auditoria de "último acesso": não precisa atrasar a resposta do login por causa dela
        this.repo
            .registrarAcesso(user.id as number)
            .catch((erro) => logger.error({ err: erro, userId: user.id }, "falha ao registrar último acesso"));

        logger.info({ email, userId: user.id, empresaId: user.empresa_id }, "login bem-sucedido");

        const token = gerarToken({
            id: user.id as number,
            role: user.role,
            empresa_id: user.empresa_id as string,
            versao_sessao: user.versao_sessao,
        });

        return {
            token,
            user: {
                id: user.id,
                nome: user.nome,
                email: user.email,
                role: user.role,
                empresa_id: user.empresa_id,
                // conta criada pelo painel: a tela leva direto para a troca da senha temporária
                deve_trocar_senha: user.deve_trocar_senha === true
            },
            permissoes: [...(perfil?.permissoes ?? [])],
            modulos: [...(perfil?.modulos ?? [])]
        };
    }
}
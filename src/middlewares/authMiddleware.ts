import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { TokenPayload } from "../types/auth";

export function authMiddleware(req: Request, res: Response, next: NextFunction) {

    const header = req.headers.authorization;

    if (!header) {
        return res.status(401).json({ error: "Token não enviado" });
    }

    const token = header.split(" ")[1];

    try {
        // fixa o algoritmo (nunca aceita "none" nem deixa o header do token
        // escolher) — defesa em profundidade contra confusão de algoritmo,
        // mesmo não tendo hoje nenhuma chave assimétrica no sistema
        const decoded = jwt.verify(token, process.env.JWT_SECRET as string, { algorithms: ["HS256"] }) as TokenPayload;

        req.user = decoded;
        req.empresaId = decoded.empresa_id;

        next();
    } catch {
        return res.status(401).json({ error: "Token inválido" });
    }
}
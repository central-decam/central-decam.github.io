# Plano de migração do Firestore — Central DECAM

Estado atual: documento único `central/state` (demandas, equipe, férias, projetos, RV, avatares, auditoria) + `public/agenda` (somente nome e atividade dos especialistas).

## Riscos atuais
- Limite de 1 MiB por documento; fotos/avatares em base64 aceleram o crescimento.
- Concorrência: transações evitam sobrescrita, mas todo salvamento reescreve o documento inteiro.
- Permissão: quem lê `central/state` lê tudo, inclusive RV. Hoje as regras liberam só Pablo e a ponte.

## Migração gradual proposta (sem executar sem aprovação)
1. Backup JSON completo + exportação do Firestore; testar restauração.
2. Criar coleções: `demandas`, `instrutores`, `teamDays` (por mês), `projetos`, `decisoes`.
3. Mover RV para documento privado `privado/rv` com regra só admin; equipe comum nunca lê.
4. Avatares/fotos para Firebase Storage, guardando só a URL.
5. Leitura dupla temporária (novo com fallback ao antigo), escrita dupla por uma semana.
6. Conferir contagens (demandas, instrutores, teamDays, RV) antes/depois.
7. Desligar o documento único mantendo backup arquivado para reversão.

## Dependências a mapear antes
- Ponte Power Automate (importa demandas), agenda pública, exportações CSV/JSON, aba RV, avatares.

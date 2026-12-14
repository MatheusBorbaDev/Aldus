/**
 * Módulo Escolas (03/12/2026). "Para professores" só aparece para todos depois que o dono aprovar o texto da Política sobre os dados do
 * pedido (nome, escola, cidade, estado e mensagem). Texto aprovado pelo dono em 03/12/2026 (Política 0.22): ligado.
 */
export const SCHOOLS_ENABLED = true;

/**
 * Turmas (etapas 2 a 8): desligadas no app até o dono aprovar os textos dos Termos e da Política sobre turmas com alunos de 13 anos ou
 * mais, livros enviados e campeonatos. Textos aprovados pelo dono em 03/12/2026 (Política 0.23, Termos item 16, página "Para escolas"): ligado.
 */
export const SCHOOL_CLASSES_ENABLED = true;

/**
 * Denunciar um arquivo da turma. Depende da migração `20261214190000_school_file_reports.sql`, que espera a autorização do dono: desligado
 * até ela ser aplicada (depois de o site novo ir ao ar, porque o Admin antigo não conhece esse tipo de denúncia) e conferida.
 */
export const SCHOOL_FILE_REPORTS_ENABLED: boolean = false;

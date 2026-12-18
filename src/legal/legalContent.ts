import {
  controllerDescription,
  LEGAL_EFFECTIVE_DATE,
  LEGAL_REVIEW_STATUS,
  LEGAL_DOCUMENT_VERSION,
  legalContactDescription,
} from "./legalConfig";

export interface LegalLink {
  label: string;
  url: string;
}

export interface LegalSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  links?: LegalLink[];
}

export interface LegalDocument {
  title: string;
  subtitle: string;
  sections: LegalSection[];
}

const identitySection: LegalSection = {
  heading: "Responsável e contato",
  paragraphs: [controllerDescription(), `Canal legal e de privacidade: ${legalContactDescription()}`],
};

const versionSection: LegalSection = {
  heading: "Versão deste documento",
  paragraphs: [
    `Versão ${LEGAL_DOCUMENT_VERSION}, vigente a partir de ${LEGAL_EFFECTIVE_DATE}.`,
    LEGAL_REVIEW_STATUS + ". O texto descreve a implementação técnica observada nesta versão e poderá ser atualizado após revisão jurídica ou mudança do serviço.",
  ],
};

/** Definir e traduzir no leitor: texto aprovado pelo dono em 30/11/2026; igual na Política e em "Privacidade e Dados". */
/** Estudo entre aparelhos (Política 0.24, texto aprovado pelo dono em 18/12/2026). */
export const STUDY_SYNC_DISCLOSURE = "O que você cria no Estudo também é sincronizado com a conta, para continuar em outros aparelhos: decks, flashcards (texto, alternativas, lacunas e, nas figuras, a imagem recortada), as revisões (data, nota de 1 a 4 e tempo de resposta), o vocabulário (palavra, frase do livro em que ela aparece e título do livro), as fichas de personagens e conceitos com os trechos ligados, as frases de capítulo e os ajustes do Estudo (limite diário, agendador e Vocabulário pausado). A sessão em andamento e o simulado ficam só no aparelho. Esses dados ficam em tabelas privadas, lidas e gravadas só pela própria conta, sem criptografia de ponta a ponta.";
const LOOKUP_DISCLOSURE = "Ao tocar em Definir, o texto selecionado é enviado ao Wikcionário, da Wikimedia. No site, ao tocar em Traduzir, o texto selecionado é enviado ao Google Tradutor. Esses serviços também recebem dados normais de conexão, como o endereço IP. No Android, a tradução é feita no aparelho pelo ML Kit, e o texto traduzido não é enviado ao Google. Os idiomas são baixados do Google somente após a sua confirmação, e o ML Kit pode enviar ao Google métricas técnicas de desempenho e uso. O Aldus não envia o capítulo nem o arquivo do livro para esses recursos.";

export const privacyDocument: LegalDocument = {
  title: "Política de Privacidade",
  subtitle: "Como o Aldus Reader trata dados nesta versão.",
  sections: [
    {
      heading: "Fonte Google Drive opcional",
      paragraphs: [
        "O Aldus não acessa a sua conta Google para usar o Drive. Você cola o link de uma pasta compartilhada como “Qualquer pessoa com o link”, e o aplicativo lê somente essa pasta, suas subpastas e pastas alcançadas por atalhos dentro dela; um atalho pode apontar para fora da pasta original. Quem tiver o link da pasta também consegue ver os arquivos, pela regra de compartilhamento do próprio Google. Baixamos apenas livros escolhidos. Não enviamos livros nem alteramos arquivos no Drive.",
        "O Google recebe os IDs das pastas/arquivos, a chave pública do aplicativo e pedidos normais de listagem/download, sem dados da sua conta. Nomes, IDs, relações entre pastas, caminhos, formato, tamanho e datas compõem um catálogo de metadados local em SQLite ou IndexedDB. A navegação e a pesquisa usam esse catálogo, inclusive sem conexão. Indexar não baixa EPUB/PDF; pesquisar não envia a consulta ao Google nem refaz a indexação. O catálogo da fonte não é enviado ao Supabase. Após importar um livro, ele integra a biblioteca pessoal e seu arquivo e dados de leitura podem ser sincronizados privadamente com a conta Aldus, independentemente da fonte original.",
        "Não há login no Drive, token nem permissão da sua conta Google a revogar. Remover a fonte elimina configuração, catálogo local e vínculos remotos. Livros já importados, arquivos, capas, progresso e anotações permanecem. Para impedir a leitura da pasta, desfaça o compartilhamento por link no próprio Google Drive.",
      ],
    },
    {
      heading: "1. Escopo e transparência",
      paragraphs: [
        "Esta política cobre o aplicativo Aldus Reader, incluindo autenticação, biblioteca local, leitura, estudo e pesquisa em catálogos. Ela não transforma todos os tratamentos em consentimento e não substitui avisos específicos que possam ser necessários.",
        "A implementação atual foi auditada a partir do código do projeto. Configurações externas e práticas operacionais do ambiente de produção ainda precisam de validação antes de uma publicação comercial.",
      ],
    },
    identitySection,
    {
      heading: "2. Dados de conta e autenticação",
      bullets: [
        "Email, identificador da conta, nome de usuário, nome de exibição e, quando informado, avatar.",
        "Provedor de autenticação, estado da conta, função e liberações individuais de recursos.",
        "Sessão e credenciais técnicas de acesso administradas pelo SDK do Supabase e armazenadas no dispositivo. O Aldus não deve exibir nem registrar senhas ou tokens em texto aberto.",
        "No login com Google, dados de identidade disponibilizados pelo Google e necessários para concluir a autenticação.",
        "Tema do aplicativo que você escolher (paleta e modo claro, escuro ou do sistema) e o horário da escolha, para que ele acompanhe a conta em outros aparelhos.",
        "Se você pedir para ser professor no Aldus, o nome completo, a escola, a rede (pública ou particular), a cidade, o estado e a mensagem que você escrever ficam guardados no Supabase para a equipe do Aldus avaliar o pedido. Eles não aparecem para outras pessoas e saem do servidor quando a conta é excluída.",
      ],
      paragraphs: [
        "O Supabase processa a autenticação e o perfil remoto. O Google participa no login Google, quando escolhido, e separadamente na leitura de pastas do Drive compartilhadas por link, quando a pessoa cadastra uma. A configuração efetiva, a região de hospedagem e os contratos desses provedores devem ser confirmados pelo operador do serviço.",
      ],
    },
    {
      heading: "3. Biblioteca privada e leitura offline",
      paragraphs: [
        "A biblioteca funciona primeiro no armazenamento local do dispositivo ou navegador. Livros importados pertencem à conta autenticada. Com conexão e serviço remoto disponível, EPUB/PDF, metadados, progresso, posições, favoritos, coleções, tags, marcadores, notas, grifos, comentários, nota e resenha pessoais, livros guardados sem arquivo (informações do catálogo) e o progresso que você informar são sincronizados automaticamente com o Supabase para uso nos seus dispositivos. Livros antigos sem conta só são vinculados por escolha explícita. Assets incluídos no app com identidade verificada não são enviados.",
        "As sessões de leitura medidas pelo Aldus (início, fim, tempo ativo, modo de leitura e meta de foco, sem título, trecho ou nota) e a data em que você marca um livro como concluído também são sincronizadas, para que o Diário, a meta do ano e as estatísticas acompanhem a conta.",
        STUDY_SYNC_DISCLOSURE,
        "Quando você importa MOBI, AZW3, FB2, DOCX, TXT ou CBZ, o arquivo é convertido para EPUB ou PDF no próprio aparelho. Nessa importação, o Aldus não envia o arquivo original ao Supabase; a sincronização usa o EPUB ou PDF resultante.",
        "Os arquivos ficam em bucket privado da conta; não são publicados nem compartilhados entre usuários. Não há criptografia de ponta a ponta. Capas locais, capítulos extraídos, cache/OCR, catálogo das fontes, histórico e aparência do leitor (letra, margens e cores da página) permanecem no dispositivo; o tema do aplicativo acompanha a conta. Em outro aparelho, a biblioteca recebe metadados e o arquivo é baixado e validado quando você abre o livro. Sem rede, arquivos já locais funcionam e alterações aguardam sincronização.",
        "Quando a pessoa escolhe reconhecer o texto de um PDF no Android, as páginas necessárias são renderizadas e processadas no próprio aparelho pelo ML Kit Text Recognition com modelo latino incluído no aplicativo. O arquivo, as imagens das páginas e o texto reconhecido não são enviados pelo Aldus nem pelo ML Kit a servidores para executar o OCR.",
      ],
      bullets: [
        "Título, autoria, nome, tipo, tamanho e hash do arquivo, datas e contagens técnicas.",
        "Favoritos, coleções, etiquetas, série, volume, estado de leitura, nota e resenha pessoais e o progresso que você informar.",
        "Tema, tipografia, margens, brilho, modo de PDF e outras preferências do leitor.",
        "Marcadores, notas, grifos, trechos destacados, comentários e respectivas posições no livro.",
      ],
    },
    {
      heading: "4. Pesquisa, fontes e serviços externos",
      paragraphs: [
        "Ao pesquisar livros no catálogo do Aldus, só o texto buscado, o ISBN ou o nome da categoria é enviado ao Google Books e ao Open Library. Ao usar fontes cadastradas pela própria pessoa (Google Drive, JSON, OPDS ou HTML), a consulta vai diretamente a essa fonte. Cada origem recebe dados usuais de conexão, como endereço IP, data, cabeçalhos e a consulta, conforme suas próprias regras.",
        LOOKUP_DISCLOSURE,
        "Ao tocar em Comprar, o Aldus abre a busca da loja com o título e o autor do livro; a loja recebe esses dados e os dados normais de conexão. Quando houver código de afiliado, a loja pode pagar uma comissão ao Aldus pelas compras, sem custo extra para você.",
        "Downloads são obtidos diretamente da origem indicada. O histórico de busca do Aldus permanece local.",
      ],
    },
    {
      heading: "5. Sensores, diagnósticos e permissões",
      paragraphs: [
        "Se o recurso anti-enjoo for ativado em Android compatível, amostras de movimento são usadas em memória para posicionar indicadores visuais. O código auditado não persiste nem envia essas amostras; apenas a preferência de ativação é salva localmente.",
        "O SDK do ML Kit pode contatar serviços do Google para correções, informações de compatibilidade de aceleradores e métricas de desempenho e uso. O modelo de OCR desta versão é empacotado no aplicativo e não precisa ser baixado para reconhecer texto; o conteúdo e o resultado do OCR permanecem no dispositivo. As divulgações de segurança de dados e os termos do fornecedor devem ser revistos antes da publicação.",
        "Há diagnósticos técnicos opcionais, desativados por padrão, que escrevem no console campos previamente permitidos sobre autenticação, busca, leitura, reflow e sensores. Não foram encontrados SDKs próprios de publicidade, analytics ou crash reporting. Logs do sistema operacional, da hospedagem e dos provedores externos devem ser avaliados separadamente.",
      ],
    },
    {
      heading: "6. Finalidades",
      bullets: [
        "Criar e proteger a conta, manter a sessão e controlar o acesso a recursos.",
        "Importar, organizar e exibir livros; sincronizar privadamente arquivos e dados de leitura entre dispositivos da mesma conta; salvar progresso, preferências e materiais de estudo.",
        "Executar pesquisas e downloads solicitados em catálogos externos.",
        "Investigar falhas técnicas quando diagnósticos forem deliberadamente habilitados.",
      ],
    },
    {
      heading: "7. Bases legais",
      paragraphs: [
        "Conforme a operação e o contexto, o tratamento poderá se apoiar na execução de contrato ou de procedimentos solicitados pela pessoa, no cumprimento de obrigação legal, no exercício regular de direitos, em interesse legítimo sujeito a avaliação e salvaguardas, ou em consentimento específico quando essa for a base adequada. A Política de Privacidade não é um consentimento geral.",
        "O enquadramento definitivo por operação, inclusive para menores de idade e eventuais dados sensíveis, depende de revisão jurídica antes da oferta comercial.",
      ],
    },
    {
      heading: "8. Compartilhamento e transferências",
      bullets: [
        "Supabase: autenticação, perfil, biblioteca privada, arquivos EPUB/PDF e dados de leitura sincronizados.",
        "Google: autenticação escolhida pela pessoa e consultas/downloads de pastas do Drive compartilhadas por link, quando cadastradas.",
        "Catálogos, sites e serviços escolhidos: consulta, navegação e download solicitado.",
        "Clubes da Comunidade: o trecho do livro que você marca num clube só aparece para os outros membros se você permitir. A permissão vale para cada clube, começa desligada e pode ser desligada quando você quiser. Os outros membros também veem seu @usuário, o nome do seu perfil, se você o publicou e ele não é privado, e os comentários do clube. Os comentários só aparecem para quem marcou que chegou ao trecho correspondente. Pessoas bloqueadas, em qualquer dos dois sentidos, não veem essas informações uma da outra.",
        "Google Books (Google), Open Library (Internet Archive) e Wikidata (Wikimedia): quando você busca um livro ou abre a vitrine do catálogo, só o texto buscado, o ISBN ou o nome da categoria é enviado a essas fontes, para trazer título, autor, edição, sinopse, assuntos e capa. O Google Books recebe o pedido com a chave pública do aplicativo, sem dados da sua conta Google ou Aldus. Nada da sua biblioteca ou dos seus arquivos é enviado; “Para você” e o sorteio são calculados no seu aparelho. As buscas recentes ficam só neste aparelho, separadas por conta, por até 7 dias.",
        "Autoridades ou terceiros quando houver fundamento e obrigação jurídica aplicável.",
      ],
      paragraphs: [
        "Provedores podem operar infraestrutura em outros países. A localização, os mecanismos de transferência internacional e as garantias contratuais ainda precisam ser confirmados na implantação de produção.",
      ],
    },
    {
      heading: "9. Retenção, exclusão e segurança",
      paragraphs: [
        "Dados locais permanecem enquanto estiverem no armazenamento do aplicativo ou navegador, até serem removidos pela própria funcionalidade disponível, pela limpeza do armazenamento ou pela desinstalação. Alguns fluxos usam exclusão lógica e backups exportados permanecem sob controle de quem os criou.",
        "Remover deste dispositivo apaga a cópia local depois de verificar a cópia remota e mantém o livro na conta. Remover da minha biblioteca gera uma exclusão que se propaga aos seus dispositivos; offline, ela aguarda conexão. O arquivo remoto é excluído após confirmação, com nova tentativa em caso de falha. Registros de exclusão e recibos técnicos são mantidos para evitar reaparecimento por aparelhos antigos. Bytes em caches de outros dispositivos e backups do provedor podem permanecer; sair da conta bloqueia o acesso no app, sem apagar todos os bytes locais.",
        "Você pode excluir a conta em Conta → Excluir conta. A exclusão apaga do servidor os arquivos dos livros guardados na nuvem, a biblioteca da conta, o progresso, os marcadores, os grifos, as notas, as sessões de leitura e o Estudo sincronizados (decks, flashcards, revisões, vocabulário, fichas e frases de capítulo), o perfil, o plano e o que foi publicado na Comunidade, incluindo os clubes dos quais você cuida no momento da exclusão. Um clube que você criou e passou para outra pessoa ao sair continua existindo, com o nome, o livro, a descrição e os trechos que você escreveu, mas sem registro de que foi criado por você e sem os seus comentários. As cópias guardadas no aparelho continuam lá até a remoção do app ou dos dados dele. O registro interno das ações da administração sobre a conta é mantido para auditoria, e registros técnicos e cópias de segurança dos provedores podem conter dados por um período, conforme a política de cada provedor. O projeto ainda não define um prazo formal único para os demais dados remotos.",
        "São empregados controles técnicos presentes no projeto, como armazenamento isolado pelo sistema, validações de entrada e regras de acesso preparadas para o backend. Nenhum sistema é infalível, e a aplicação efetiva das regras remotas precisa ser verificada no ambiente de produção.",
      ],
    },
    {
      heading: "10. Direitos da pessoa titular",
      paragraphs: [
        "A LGPD prevê direitos que podem incluir confirmação de tratamento, acesso, correção, anonimização, bloqueio ou eliminação nos casos cabíveis, portabilidade quando regulamentada, informação sobre compartilhamentos, revisão de decisões automatizadas e revogação do consentimento quando ele for a base utilizada.",
        `Solicitações devem usar o canal indicado em “Responsável e contato”. Enquanto o canal dedicado não estiver publicado, esta versão não deve ser apresentada como pronta para operação comercial sem uma alternativa válida de atendimento.`,
      ],
    },
    {
      heading: "11. Crianças e adolescentes",
      paragraphs: [
        "O aplicativo não possui, nesta versão, fluxo específico de verificação de idade ou consentimento parental. O tratamento de dados de crianças e adolescentes exige avaliação e controles próprios antes de direcionar o serviço a esse público.",
        "Nas turmas, a idade é declarada pelo aluno ao entrar, como descrito na seção 12.",
      ],
    },
    {
      heading: "12. Turmas",
      paragraphs: [
        "Ao entrar numa turma, você informa se tem de 13 a 17 anos ou 18 ou mais; quem tem de 13 a 17 confirma que o responsável sabe. O Aldus não aceita alunos com menos de 13 anos. O professor da turma vê seu nome de exibição (ou @), onde você está nos livros da turma, o tempo de leitura medido neles, se grifou e quantas vezes (nunca o trecho nem as notas), seus acertos nos decks e suas respostas e posição nos campeonatos. Os outros alunos veem só seu nome no ranking. Arquivos enviados pelo professor ficam num espaço privado da turma no Supabase, só para o professor e os alunos dela, e são apagados quando o livro sai da turma ou a turma é excluída. Ao sair da turma, ou ser removido, o professor deixa de ver seus dados nela, e suas respostas e resultados na turma são apagados.",
      ],
    },
    {
      heading: "13. Legislação de referência",
      paragraphs: [
        "O texto considera a Lei nº 13.709/2018 (LGPD) e, quando aplicável ao serviço, a Lei nº 12.965/2014 (Marco Civil da Internet). A referência a essas normas não é uma certificação de conformidade.",
      ],
      links: [
        { label: "LGPD — texto compilado no Planalto", url: "https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm" },
        { label: "Marco Civil da Internet — Planalto", url: "https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2014/lei/l12965.htm" },
      ],
    },
    versionSection,
  ],
};

export const termsDocument: LegalDocument = {
  title: "Termos de Uso",
  subtitle: "Regras iniciais para usar o Aldus Reader.",
  sections: [
    { heading: "1. Aceitação", paragraphs: ["Ao criar uma conta ou usar o Aldus Reader, você declara que leu estes Termos e a Política de Privacidade. Essa declaração não substitui consentimentos específicos exigidos para tratamentos que dependam de consentimento."] },
    { heading: "2. Objeto e estágio do serviço", paragraphs: ["O Aldus Reader é um leitor, organizador, ferramenta de descoberta e ferramenta de estudo. Seu objetivo é facilitar a leitura de obras em domínio público, conteúdos disponibilizados por fontes autorizadas e arquivos obtidos legalmente pela própria pessoa.", "O aplicativo está em implantação inicial. Recursos podem mudar, falhar ou permanecer indisponíveis, e algumas integrações dependem de configuração externa ainda não concluída. O serviço não é apresentado como certificadamente compatível com toda exigência jurídica ou técnica."] },
    { heading: "3. Conta", paragraphs: [
      "Você deve fornecer informações corretas, proteger suas credenciais e comunicar uso não autorizado pelo canal disponível.",
      "Uma conta pode ser pausada, banida ou excluída pela administração do Aldus quando isso for necessário para segurança, cumprimento da lei ou prevenção de abuso, incluindo o descumprimento destes Termos. A medida deve ser proporcional ao caso.",
      "• Pausa: impede temporariamente o uso da conta no Aldus. Pode ter data para terminar, e nesse caso a conta volta sozinha. Sem data, a conta fica pausada até ser reativada pela administração. A pausa, por si só, não apaga os livros, as notas e o progresso guardados na conta.",
      "• Banimento: impede o uso da conta no Aldus por tempo indeterminado. Só o responsável pelo Aldus pode banir uma conta ou desfazer o banimento. O banimento, por si só, não apaga os dados da conta.",
      "• Exclusão pela administração: só pode ser feita pelo responsável pelo Aldus e somente em uma conta que já esteja pausada ou banida. É definitiva e não pode ser desfeita. Ela apaga os dados da conta no servidor, com as exceções descritas na Política de Privacidade. A exclusão, por si só, não impede um novo cadastro com o mesmo e-mail.",
      "Com a conta pausada ou banida, as suas publicações na Comunidade ficam ocultas para outras pessoas, sem serem apagadas por essa medida. Ao entrar no aplicativo com conexão, você vê a situação da conta, a data de término (se houver), a mensagem escrita para você (se houver) e o contato do suporte. O motivo interno fica no registro da administração e não aparece nessa tela.",
      "Dúvidas ou pedidos de revisão podem ser enviados para suporte@aldusreader.com.br. Estes Termos não limitam os direitos garantidos pela lei.",
    ] },
    { heading: "4. Uso permitido", bullets: ["Ler e organizar arquivos aos quais você tenha acesso legítimo.", "Criar anotações e materiais de estudo próprios.", "Consultar e baixar obras oferecidas legalmente pelas fontes escolhidas.", "Usar os recursos sem prejudicar terceiros, a infraestrutura ou a segurança do serviço."] },
    { heading: "5. Uso proibido", bullets: ["Violar direitos autorais, privacidade, segredo, marcas ou outros direitos.", "Contornar controles de acesso, explorar vulnerabilidades ou interferir no serviço.", "Distribuir malware, conteúdo ilícito ou material cuja disponibilização não esteja autorizada.", "Usar automação de forma incompatível com limites, termos ou robots.txt das fontes consultadas."] },
    { heading: "6. Conteúdo do usuário", paragraphs: ["Os direitos de cada obra permanecem com seus respectivos titulares. Você conserva os direitos sobre seus materiais próprios, como notas e comentários de sua autoria, e deve ter autorização para usar e armazenar os arquivos que importa. O Aldus recebe as permissões técnicas necessárias para processar, armazenar privadamente e sincronizar esse conteúdo entre seus dispositivos. Esta função não publica livros, não gera links de compartilhamento e não disponibiliza a biblioteca a outras contas.", "Quem cuida de um clube pode sair dele. O membro ativo que está no clube há mais tempo passa a cuidar dele, e a conversa continua disponível para os membros, incluindo os comentários de quem saiu. Se não houver outro membro ativo, quem cuida do clube só pode excluí-lo. Ao sair, seu trecho marcado é apagado. Um clube ocultado pela moderação não pode ser passado para outra pessoa."] },
    { heading: "7. Livros, domínio público e fontes externas", paragraphs: ["O Aldus é um leitor para arquivos que você já tem o direito de usar. Ele não vende nem empresta livros e não oferece meio de enviar seus arquivos a outras pessoas, exceto o envio do professor à própria turma (item 16). Importe apenas obras em domínio público, com licença aberta ou cópias que você adquiriu legalmente. Não use o Aldus para compartilhar obras protegidas por direitos autorais.", "Resultados, capas, descrições, arquivos e páginas externas são fornecidos por terceiros. Disponibilidade em um catálogo não garante domínio público, licença ou autorização em sua jurisdição. Mesmo quando a obra original está em domínio público, uma tradução, edição, ilustração ou apresentação pode ter proteção própria. Verifique os direitos aplicáveis antes de baixar, copiar ou compartilhar."] },
    { heading: "8. Propriedade do aplicativo", paragraphs: ["O software, a identidade visual e os elementos próprios do Aldus são protegidos conforme a legislação e as licenças aplicáveis. Componentes de terceiros permanecem sujeitos às licenças indicadas em “Licenças de terceiros”. Estes Termos não transferem propriedade intelectual."] },
    { heading: "9. Privacidade", paragraphs: ["A biblioteca mantém cópias locais para leitura offline e sincroniza arquivos e dados pessoais de leitura em infraestrutura privada vinculada à conta. A Política de Privacidade detalha provedores, exclusões e limites. A aceitação destes Termos não é consentimento geral para qualquer tratamento."] },
    { heading: "10. Recursos experimentais", paragraphs: ["Reflow de PDF, sensores, catálogos e diagnósticos podem depender do aparelho, da rede ou de serviços externos. Resultados de extração, paginação e pesquisa podem conter erros. Preserve os arquivos originais e backups importantes."] },
    { heading: "11. Disponibilidade e alterações", paragraphs: ["O serviço pode ser atualizado, suspenso ou descontinuado. Quando uma mudança material exigir aviso ou nova manifestação, o procedimento adequado deverá ser adotado. Alterações não devem retroagir para retirar direitos já adquiridos."] },
    { heading: "12. Isenção limitada", paragraphs: ["O Aldus é uma ferramenta de leitura e não fornece aconselhamento jurídico, educacional ou profissional. Nada nestes Termos exclui garantias ou responsabilidades que não possam ser afastadas pela legislação aplicável."] },
    { heading: "13. Responsabilidade", paragraphs: ["Eventual responsabilidade será analisada conforme a lei, a natureza do dano, a conduta das partes e os limites que possam ser validamente aplicados. Não há renúncia a direitos do consumidor nem exclusão antecipada de responsabilidade obrigatória."] },
    { heading: "14. Encerramento", paragraphs: [
      "Você pode excluir a conta em Conta → Excluir conta. Isso encerra o acesso e apaga os dados da conta no servidor, com as exceções descritas na Política de Privacidade.",
      "Com a conta pausada ou banida, essa opção não fica disponível na tela de conta bloqueada. Nesse caso, você pode pedir a exclusão pelo e-mail suporte@aldusreader.com.br. A administração também pode excluir uma conta nas condições da seção 3.",
      "Nos dois casos, as cópias guardadas no aparelho não são apagadas pela exclusão no servidor. Elas podem ser removidas pelos controles do aplicativo, do navegador ou do sistema.",
    ] },
    { heading: "15. Lei e solução de conflitos", paragraphs: ["Aplica-se a legislação brasileira quando pertinente, inclusive normas de proteção de dados, internet, consumo e direitos autorais. Foro, mediação e canal de atendimento dependem da identificação formal do responsável e de revisão jurídica; direitos inderrogáveis permanecem preservados."] },
    { heading: "16. Turmas", paragraphs: ["Turmas são para alunos de 13 anos ou mais, e o professor não deve convidar quem tem menos. O professor só envia arquivos que tem o direito de distribuir à turma (de domínio público, de autoria própria ou com licença) e responde por essa declaração. Arquivo denunciado pode ser retirado pelo Aldus. A aprovação de professor e o plano grátis de escola pública podem ser revistos pelo Aldus."] },
    identitySection,
    versionSection,
  ],
};

export const copyrightDocument: LegalDocument = {
  title: "Direitos Autorais e Conteúdo",
  subtitle: "Responsabilidades sobre livros, catálogos e materiais de estudo.",
  sections: [
    { heading: "Conteúdo importado", paragraphs: ["O Aldus Reader funciona como leitor e ferramenta de organização, indexação e descoberta; ele não adquire direitos sobre as obras que localiza ou abre. A presença de um arquivo no dispositivo não prova autorização para reproduzir, adaptar, distribuir ou disponibilizar a obra. Use apenas conteúdo próprio, licenciado, autorizado ou em domínio público conforme a lei aplicável."] },
    { heading: "Sincronização privada da conta", paragraphs: ["EPUB/PDF importados podem ser armazenados privadamente no Supabase e sincronizados entre os seus dispositivos. O armazenamento privado não altera a titularidade da obra nem substitui a autorização necessária para usá-la e armazená-la. A função não oferece publicação, links de livros, biblioteca entre usuários ou marketplace. Catálogos e fontes externas mantêm seus próprios termos e licenças."] },
    { heading: "Catálogos e downloads", paragraphs: ["Google Books, Open Library, Wikidata e as fontes que você cadastrar são serviços independentes e respondem pelo que disponibilizam. O catálogo do Aldus mostra só informações sobre os livros (título, autor, sinopse, capa), nunca o conteúdo nem links de download. O Aldus não afirma ser proprietário desses acervos. Uma obra em domínio público pode aparecer em tradução ou edição ainda protegida; consulte a licença e os termos da própria fonte."] },
    { heading: "Proteções tecnológicas", paragraphs: ["O Aldus não se destina a remover DRM, romper controles de acesso ou contornar medidas tecnológicas de proteção. Não use o aplicativo para obter ou distribuir conteúdo de forma ilícita."] },
    { heading: "Notas, grifos e exportações", paragraphs: ["Trechos de obras podem aparecer em grifos, notas e arquivos exportados. O uso de citações e cópias deve respeitar finalidade, extensão, atribuição e demais limites legais."] },
    { heading: "Software e marca", paragraphs: ["A marca Aldus Reader, sua interface e código próprio não são licenciados por estes avisos. Bibliotecas de código aberto mantêm seus respectivos direitos e licenças, listados na tela “Licenças de terceiros”."] },
    { heading: "Comunicação sobre conteúdo", paragraphs: ["Uma comunicação deve identificar a obra, o titular ou representante, a localização do conteúdo, a justificativa do pedido e um meio de resposta. O canal dedicado será o mesmo indicado abaixo quando estiver configurado. Nenhuma remoção automática é prometida sem análise do caso e das obrigações aplicáveis."] },
    { heading: "Legislação de referência", paragraphs: ["A Lei nº 9.610/1998 disciplina direitos autorais no Brasil. Exceções, domínio público, licenças e regras de outras jurisdições exigem análise do caso concreto."], links: [{ label: "Lei de Direitos Autorais — Planalto", url: "https://www.planalto.gov.br/ccivil_03/leis/l9610.htm" }] },
    identitySection,
    versionSection,
  ],
};

export const dataDocument: LegalDocument = {
  title: "Privacidade e Dados",
  subtitle: "Resumo prático dos lugares por onde seus dados passam.",
  sections: [
    { heading: "Fica no dispositivo", bullets: ["Cópias dos livros baixados para leitura offline.", "Catálogo e configuração das fontes; remover a fonte mantém os livros já importados.", "Capas locais, capítulos, cache de reflow/OCR, aparência, histórico e preferência anti-enjoo.", "No Android, a lista das pastas escolhidas para procurar livros e o registro dos arquivos já importados ou ocultos, separados por conta."], paragraphs: ["Alterações de leitura feitas offline ficam pendentes de sincronização. Backups exportados ficam sob sua responsabilidade."] },
    { heading: "Vai para o Supabase", bullets: ["Conta, autenticação, perfil e sessão técnica.", "Arquivo EPUB/PDF privado, metadados e dados pessoais de leitura: progresso, posições PDF, favoritos, coleções, tags, marcadores, notas, grifos, comentários, nota e resenha pessoais, livros guardados sem arquivo (informações do catálogo) e o progresso que você informar."], paragraphs: ["A sincronização ocorre ao entrar, voltar ao app, importar, editar ou selecionar Sincronizar agora. Arquivos de outro dispositivo só são baixados ao abrir. Os arquivos não são públicos; não há criptografia de ponta a ponta. As regras de acesso da biblioteca privada estão aplicadas no servidor. Os testes dessas regras com contas reais ainda não foram concluídos nesta fase beta."] },
    { heading: "Vai para Google e fontes escolhidas", bullets: ["Google recebe o fluxo de login quando escolhido e, separadamente, pedidos de listagem/download com IDs das pastas/arquivos de uma pasta do Drive compartilhada por link. O Drive não é acessado pela sua conta Google; o app indexa a pasta do link, subpastas e destinos de atalhos alcançados nessa árvore. Navegação e busca usam metadados locais; download ocorre somente por ação explícita.", "O ML Kit pode enviar ao Google métricas técnicas de desempenho e uso do SDK; o conteúdo e o resultado do OCR não são enviados para processar o reconhecimento.", "Google Books e Open Library recebem o texto buscado no catálogo e dados normais de conexão.", LOOKUP_DISCLOSURE, "A origem do livro recebe o pedido de download." ] },
    { heading: "Sensores e diagnósticos", paragraphs: ["Movimento é processado em memória no Android quando o recurso anti-enjoo está ligado. Diagnósticos opcionais vão apenas para o console no código auditado e vêm desligados por padrão. A política completa explica as ressalvas sobre logs de plataforma e provedores."] },
    { heading: "Seus controles atuais", bullets: ["Sincronizar agora e revisar conflitos em Ajustes.", "Escolher livros antigos a vincular à conta.", "Remover só a cópia deste dispositivo ou remover da biblioteca em todos os seus dispositivos. Exclusões remotas aguardam conexão e confirmação.", "Escolher fontes/sensores, editar perfil e exportar organização e grifos."], paragraphs: ["Para excluir a conta, use Conta → Excluir conta: os dados da conta saem do servidor e as cópias no aparelho continuam até você removê-las. Ainda não há prazo formal único de retenção remota. Registros de exclusão e recibos de operações são mantidos enquanto a conta existe, para impedir que itens reapareçam. Consulte a política completa."] },
    identitySection,
    versionSection,
  ],
};

export const aboutDocument: LegalDocument = {
  title: "Sobre o Aldus Reader",
  subtitle: "Leitura atenta, biblioteca própria e estudo sem ruído.",
  sections: [
    { heading: "Nossa proposta", paragraphs: ["O Aldus nasceu de uma ideia simples: ler pelo celular também pode ser uma experiência prazerosa. Em uma época em que carregamos praticamente tudo no bolso, acreditamos que a literatura também pode estar ali — organizada, confortável e acessível.", "O Aldus Reader é um leitor de livros digitais pensado para leitura concentrada, organização pessoal e estudo. Ele lê EPUB e PDF e converte outros formatos compatíveis, sem proteção (DRM), no próprio aparelho. A biblioteca fica prioritariamente no dispositivo: você escolhe os arquivos, ajusta a experiência e constrói seu próprio percurso de leitura.", "O projeto busca reduzir barreiras entre uma pessoa e um bom livro, tornar a leitura digital mais agradável e ajudar leitores a descobrir obras legalmente disponíveis sem exigir grandes gastos. Queremos reacender a faísca da literatura no Brasil: transformar alguns minutos livres em páginas, capítulos e histórias que permanecem conosco.", "Essa proposta combina o silêncio de uma boa página com recursos digitais úteis — progresso, temas, reflow, anotações e fontes públicas — sem transformar a leitura em uma disputa por atenção."] },
    { heading: "Por que “Aldus”?", paragraphs: ["O nome homenageia Aldus Manutius, ou Aldo Manuzio (c. 1450–1515), humanista, editor e impressor ativo em Veneza. Sua oficina tornou-se especialmente conhecida pela preservação, edição cuidadosa e circulação de textos clássicos gregos e latinos, em colaboração com estudiosos.", "A partir de 1501, sua produção ajudou a difundir edições em formato octavo, menores, leves e portáteis. Elas são um antecedente importante do livro de bolso moderno, mas o Aldus Reader não atribui a Manutius a invenção absoluta de todo livro portátil ou do paperback contemporâneo.", "Séculos atrás, sua oficina ajudou grandes textos a acompanhar os leitores de seu tempo. O Aldus Reader escolheu esse nome porque busca, no contexto atual, permitir que a literatura acompanhe o leitor no dispositivo que ele já carrega todos os dias."] },
    { heading: "Princípios do produto", bullets: ["Leitura antes de distração.", "Dados locais sempre que a função permitir.", "Clareza sobre o que sai do dispositivo.", "Respeito ao arquivo original, ao leitor e aos direitos das obras.", "Evolução baseada em evidência técnica, sem promessas absolutas."] },
    { heading: "Fontes históricas consultadas", links: [
      { label: "Biblioteca Casanatense — edições aldinas", url: "https://casanatense.cultura.gov.it/en/activities/editorials/the-aldine-editions-of-the-casanatense/" },
      { label: "Biblioteca Nazionale Marciana — Aldus Manutius", url: "https://bibliotecanazionalemarciana.cultura.gov.it/en/library/digital-library/aldo-manutius-ten-interludes/" },
      { label: "Museo Correr — história da impressão em Veneza", url: "https://archivio-correr.visitmuve.it/en/mostre-en/archivio-mostre-en/words-and-images-moments-in-the-history-of-printing-and-print-making-from-the-museo-correr-collection/2006/06/4940/progetto-71/" },
    ] },
    { heading: "Estado desta apresentação", paragraphs: ["Esta é a apresentação oficial inicial do projeto. Recursos, disponibilidade e identidade institucional poderão ser refinados antes de uma publicação comercial."] },
  ],
};

import type { ScriptBlock } from "../types/radio";

export const INITIAL_BLOCKS: ScriptBlock[] = [
  {
    id: "bloco-abertura",
    code: "Bloco 01",
    title: "Abertura da Rádio e Giro SUD",
    subtitle: "Vinheta de abertura da Rádio Luz do Evangelho apresentando o Giro SUD",
    category: "abertura",
    enabled: true,
    allowMusicBed: true,
    lines: [
      {
        id: "ab-1",
        speaker: "DAVI",
        text: "Você está na Rádio Luz do Evangelho. Uma voz de esperança. Uma luz para sua jornada.",
      },
      {
        id: "ab-2",
        speaker: "CLARA",
        text: "Começa agora o Giro SUD, com as principais notícias e destaques para acompanhar o seu dia.",
      },
    ],
  },
  {
    id: "bloco-apresentacao",
    code: "Boas-vindas",
    title: "Boas-vindas e Programação da Nova Rádio",
    subtitle: "Apresentação da rádio, só músicas da Igreja em vários idiomas e quadros especiais",
    category: "extra",
    enabled: true,
    allowMusicBed: false,
    lines: [
      {
        id: "ap-1",
        speaker: "DAVI",
        text: "Sejam muito bem-vindos à nova Rádio Luz do Evangelho! Uma voz de esperança, uma luz para sua jornada.",
      },
      {
        id: "ap-2",
        speaker: "CLARA",
        text: "É uma alegria receber você nesta emissora digital independente, criada com carinho para acompanhar o seu dia com paz, fé e boa informação.",
      },
      {
        id: "ap-3",
        speaker: "DAVI",
        text: "E o que vai tocar por aqui? Nossa programação musical é dedicada exclusivamente às músicas da Igreja.",
      },
      {
        id: "ap-4",
        speaker: "CLARA",
        text: "Isso mesmo: só músicas da Igreja, escolhidas para elevar o espírito em todos os momentos do dia. Você vai ouvir hinos tradicionais, apresentações de corais, versões instrumentais suaves e canções para jovens e famílias.",
      },
      {
        id: "ap-5",
        speaker: "DAVI",
        text: "E o repertório atravessa fronteiras: além de músicas em português, teremos louvores em inglês, espanhol e vários outros idiomas, reunindo vozes do mundo inteiro na mesma sintonia.",
      },
      {
        id: "ap-6",
        speaker: "CLARA",
        text: "Além da música contínua, você acompanha o Giro SUD, nosso noticiário independente com os principais destaques e novidades para a comunidade.",
      },
      {
        id: "ap-7",
        speaker: "DAVI",
        text: "Também preparamos quadros especiais ao longo da semana: pausas de reflexão para o lar, mensagens curtas de ânimo para começar a manhã, seleções tranquilas para a noite e especiais musicais de fim de semana.",
      },
      {
        id: "ap-8",
        speaker: "CLARA",
        text: "Tudo com linguagem simples, próxima e acolhedora, para ouvir em casa, no trabalho ou no caminho. Sinta-se em casa: a Rádio Luz do Evangelho já está no ar com você!",
      },
    ],
  },
  {
    id: "bloco-2-noticias",
    code: "Bloco 02",
    title: "Templos, Missões e Conferência Geral",
    subtitle: "Rededicação em Salt Lake, 16 novas missões e ingressos digitais",
    category: "noticias",
    enabled: true,
    allowMusicBed: false,
    lines: [
      {
        id: "b2-1",
        speaker: "DAVI",
        text: "Começamos pelos templos. A Primeira Presidência anunciou que o Templo de Salt Lake será rededicado no domingo, cinco de dezembro de dois mil e vinte e sete.",
      },
      {
        id: "b2-2",
        speaker: "CLARA",
        text: "O anúncio foi feito em vinte e três de novembro, em uma carta aos líderes e membros do mundo todo. Segundo a carta, a reforma e o reforço sísmico do templo estão concluídos.",
      },
      {
        id: "b2-3",
        speaker: "DAVI",
        text: "Antes da rededicação, haverá uma visitação pública estendida, de cinco de abril a primeiro de outubro de dois mil e vinte e sete. Depois, até o fim de novembro, serão feitas a limpeza e os reparos necessários.",
      },
      {
        id: "b2-4",
        speaker: "CLARA",
        text: "Os detalhes da cerimônia ainda não foram definidos. Quem está pensando em visitar Salt Lake no ano que vem já pode marcar o período no calendário.",
      },
      {
        id: "b2-5",
        speaker: "DAVI",
        text: "No trabalho missionário, a notícia é de crescimento. Em sete de dezembro, a Igreja anunciou dezesseis novas missões, que começam a ser organizadas a partir de julho de dois mil e vinte e sete.",
      },
      {
        id: "b2-6",
        speaker: "CLARA",
        text: "Quinze delas ficam na África, e uma nas Ilhas Marshall. Com isso, o total chegará a quinhentas e vinte e uma missões no mundo.",
      },
      {
        id: "b2-7",
        speaker: "DAVI",
        text: "E há um destaque para quem fala português: Moçambique ganhará a missão Chimoio.",
      },
      {
        id: "b2-8",
        speaker: "CLARA",
        text: "Também estão na lista novas missões na Nigéria, na República Democrática do Congo, em Gana, na Tanzânia, na África do Sul, em Serra Leoa, no Gabão e no Burundi.",
      },
      {
        id: "b2-9",
        speaker: "DAVI",
        text: "De acordo com o comunicado, são mais de noventa e cinco mil missionários de tempo integral servindo hoje, o maior número da história da Igreja. Entre eles, mais de trinta mil jovens missionárias.",
      },
      {
        id: "b2-10",
        speaker: "CLARA",
        text: "E vale lembrar que cinquenta e cinco novas missões já haviam sido criadas em julho deste ano. O élder Ronald Rasband, do Quórum dos Doze Apóstolos, relacionou esse crescimento ao aumento de missionários e também de batismos de conversos.",
      },
      {
        id: "b2-11",
        speaker: "DAVI",
        text: "Atenção agora para uma mudança que interessa diretamente aos brasileiros. A partir da conferência geral de abril de dois mil e vinte e sete, os membros adultos pedirão ingressos pela internet, no site Temple Square ponto org ou no aplicativo Temple Square.",
      },
      {
        id: "b2-12",
        speaker: "CLARA",
        text: "Ou seja, os ingressos deixam de ser distribuídos pelos líderes locais. Para quem tem o registro de membro fora dos Estados Unidos, como no Brasil, os pedidos abrem a partir de meados de janeiro.",
      },
      {
        id: "b2-13",
        speaker: "DAVI",
        text: "Para quem tem o registro nos Estados Unidos, em fevereiro. É preciso ter uma conta da Igreja ligada ao número de registro de membro.",
      },
      {
        id: "b2-14",
        speaker: "CLARA",
        text: "Cada família poderá incluir até dois ingressos para amigos de outras religiões. E as crianças precisam ter pelo menos oito anos até o mês da conferência.",
      },
      {
        id: "b2-15",
        speaker: "DAVI",
        text: "Quem receber ingressos poderá pedir novamente dois anos depois. E um aviso importante: devolver ingressos com menos de vinte e quatro horas de antecedência afeta o direito de fazer novos pedidos nos dois anos seguintes.",
      },
    ],
  },
  {
    id: "bloco-intervalo",
    code: "Intervalo",
    title: "Passagem Opcional de Intervalo",
    subtitle: "Vinheta de ida e volta entre os blocos do Giro SUD",
    category: "intervalo",
    enabled: true,
    allowMusicBed: true,
    lines: [
      {
        id: "int-1",
        speaker: "CLARA",
        text: "Você está acompanhando o Giro SUD, na Rádio Luz do Evangelho. Em instantes, voltamos!",
      },
      {
        id: "int-2",
        speaker: "DAVI",
        text: "Estamos de volta! Você continua acompanhando o Giro SUD, na Rádio Luz do Evangelho.",
      },
    ],
  },
  {
    id: "bloco-3-noticias",
    code: "Bloco 03",
    title: "Educação, América do Sul e Natal",
    subtitle: "Sucesso na Escola, visita continental, mensagem de Natal e encerramento",
    category: "noticias",
    enabled: true,
    allowMusicBed: false,
    lines: [
      {
        id: "b3-1",
        speaker: "CLARA",
        text: "Na área da juventude e da educação, o programa Sucesso na Escola chegou a setenta e cinco mil jovens matriculados, em quatorze áreas da Igreja. O programa já foi aprovado em sessenta países.",
      },
      {
        id: "b3-2",
        speaker: "DAVI",
        text: "São aulas semanais gratuitas, com professores voluntários, para jovens de onze a dezoito anos, de qualquer religião. Há apoio em leitura, escrita, inglês, matemática e preparação para exames.",
      },
      {
        id: "b3-3",
        speaker: "CLARA",
        text: "As aulas complementam a escola, mas não a substituem. Segundo os indicadores do próprio programa, noventa e seis por cento dos alunos melhoram em matemática, e noventa e oito por cento melhoram na leitura.",
      },
      {
        id: "b3-4",
        speaker: "DAVI",
        text: "O anúncio chega em um ano especial: o Instituto de Religião completa cem anos, e os Seminários e Institutos passaram de um milhão e cem mil matrículas no mundo.",
      },
      {
        id: "b3-5",
        speaker: "CLARA",
        text: "Vamos à América do Sul. Em nove de novembro, em Buenos Aires, o élder Ulisses Soares, do Quórum dos Doze Apóstolos, participou de um encontro de líderes religiosos para ouvir o papa Leão Quatorze.",
      },
      {
        id: "b3-6",
        speaker: "DAVI",
        text: "O discurso do papa tratou de diálogo, amizade, dignidade humana e paz. O élder Soares destacou ter ficado impressionado com o convite sincero para que todas as pessoas promovam a paz.",
      },
      {
        id: "b3-7",
        speaker: "CLARA",
        text: "O apóstolo também lembrou que o trabalho da Igreja na América do Sul começou em Buenos Aires, há mais de cem anos, e dali se espalhou pelo continente, inclusive pelo Brasil.",
      },
      {
        id: "b3-8",
        speaker: "DAVI",
        text: "Na mesma viagem de ministração, que durou dez dias, estava prevista também uma parada no Paraguai.",
      },
      {
        id: "b3-9",
        speaker: "CLARA",
        text: "E, como estamos em dezembro, o Natal. Em sua mensagem deste ano, a Primeira Presidência convidou todos a seguir o exemplo de Jesus Cristo, tornando-se pacificadores no coração, no lar e na comunidade.",
      },
      {
        id: "b3-10",
        speaker: "DAVI",
        text: "O devocional de Natal da Primeira Presidência foi marcado para o último domingo, seis de dezembro, com mensagens centradas em Cristo e música do Coro do Tabernáculo e da Orquestra da Praça do Templo.",
      },
      {
        id: "b3-11",
        speaker: "CLARA",
        text: "Se você perdeu, a boa notícia: conforme o anúncio, o devocional pode ser baixado no site oficial da Igreja a partir dessa data.",
      },
      {
        id: "b3-12",
        speaker: "DAVI",
        text: "Recapitulando: o Templo de Salt Lake será rededicado em cinco de dezembro de dois mil e vinte e sete.",
      },
      {
        id: "b3-13",
        speaker: "CLARA",
        text: "A Igreja terá dezesseis novas missões, chegando a quinhentas e vinte e uma.",
      },
      {
        id: "b3-14",
        speaker: "DAVI",
        text: "Os ingressos da conferência geral passam a ser pedidos pela internet, a partir de meados de janeiro para quem está no Brasil.",
      },
      {
        id: "b3-15",
        speaker: "CLARA",
        text: "E o Sucesso na Escola já alcança setenta e cinco mil jovens.",
      },
      {
        id: "b3-16",
        speaker: "DAVI",
        text: "Clara, fica um bom convite para este fim de semana: ser um pacificador dentro de casa.",
      },
      {
        id: "b3-17",
        speaker: "CLARA",
        text: "Um ótimo começo, Davi. Obrigada pela companhia, e até a próxima edição.",
      },
      {
        id: "b3-18",
        speaker: "DAVI",
        text: "Um abraço, e que a luz acompanhe a sua jornada.",
      },
      {
        id: "b3-19",
        speaker: "CLARA",
        text: "O Giro SUD termina por aqui. A Rádio Luz do Evangelho continua com você. Vamos voltar à nossa programação musical!",
      },
    ],
  },
];

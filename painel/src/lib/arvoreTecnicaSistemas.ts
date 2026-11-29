// Árvores técnicas por sistema — hierarquia pai/filho ilustrativa que o
// Conecta.IA usa para encaixar um SKU na categoria correta mesmo antes da foto
// real do produto chegar. Nenhum OEM, ano, montadora ou aplicação aqui: a
// amarração com produto do Bling é feita pela taxonomia do banco, não aqui.
// Ativos próprios (glifos de maIcones.ts); nenhum conteúdo do PartSouq.
import { ARVORE_MOTOR, type NoArvoreTecnica, noPorIcone } from "./arvoreTecnicaMotor.ts";

export type { NoArvoreTecnica };
export { ARVORE_MOTOR, noPorIcone };

export const ARVORE_SUSPENSAO: NoArvoreTecnica = {
  iconeId: "sistema.suspensao",
  rotulo: "Suspensão e direção",
  nota: "Conjunto que sustenta, amortece e direciona. SKUs de reparo dividem-se em kits de suspensão e de direção.",
  filhos: [
    { iconeId: "componente.amortecedor", rotulo: "Amortecedor", nota: "Dianteiro ou traseiro; a variante define SKU." },
    { iconeId: "componente.mola-suspensao", rotulo: "Mola helicoidal", nota: "Progressiva ou linear; ambulância de carga muda SKU." },
    { iconeId: "componente.bandeja-suspensao", rotulo: "Bandeja", nota: "Braço inferior/superior; vem em peça única ou com buchas." },
    { iconeId: "componente.pivo-suspensao", rotulo: "Pivô (rótula)", nota: "Articula a bandeja à manga de eixo." },
    { iconeId: "componente.terminal-direcao", rotulo: "Terminal de direção", nota: "Rótula externa da direção." },
    { iconeId: "componente.bieleta-estabilizadora", rotulo: "Bieleta da estabilizadora", nota: "Pequena barra com duas rótulas; par por eixo." },
    { iconeId: "componente.barra-estabilizadora", rotulo: "Barra estabilizadora", nota: "Barra transversal; SKU acompanha buchas de fixação." },
    { iconeId: "componente.coxim", rotulo: "Coxim de suspensão", nota: "Isola vibração; varia por eixo e versão." },
    { iconeId: "componente.rolamento-cubo", rotulo: "Rolamento de cubo", nota: "Rolamento da roda; interno/externo ou cônjunto completo." },
  ],
};

export const ARVORE_ELETRICA: NoArvoreTecnica = {
  iconeId: "sistema.eletrica",
  rotulo: "Elétrica e ignição",
  nota: "Partida, carga, controle e sinal. A marca e a potência mudam SKU; nunca inferir compatibilidade só pelo rótulo.",
  filhos: [
    { iconeId: "componente.alternador", rotulo: "Alternador", nota: "Amperagem e polia definem SKU; retífica usa núcleo próprio." },
    { iconeId: "componente.motor-arranque", rotulo: "Motor de arranque (partida)", nota: "Dentes do pinhão, giro e tensão definem SKU." },
    { iconeId: "componente.bateria", rotulo: "Bateria 12V", nota: "Capacidade (Ah) e polaridade variam por aplicação." },
    { iconeId: "componente.bobina-ignicao", rotulo: "Bobina de ignição", nota: "Individual ou dupla; bobina ≠ módulo de ignição." },
    { iconeId: "componente.sensor", rotulo: "Sensor automotivo", nota: "Rotação, fase, oxigênio, temperatura — cada família com SKU próprio." },
    { iconeId: "componente.chicote", rotulo: "Chicote elétrico", nota: "Conjunto de fios; conector e comprimento definem SKU." },
  ],
};

export const ARVORE_TRANSMISSAO: NoArvoreTecnica = {
  iconeId: "sistema.transmissao",
  rotulo: "Embreagem e transmissão",
  nota: "Transmite torque do motor à roda. Kit de embreagem substitui disco+platô+rolamento como conjunto.",
  filhos: [
    { iconeId: "componente.kit-embreagem", rotulo: "Kit de embreagem", nota: "Vem com disco, platô e rolamento; alguns kits incluem volante." },
    { iconeId: "componente.disco-embreagem", rotulo: "Disco de embreagem", nota: "Diâmetro e número de estrias definem SKU." },
    { iconeId: "componente.plato-embreagem", rotulo: "Platô (prato) de embreagem", nota: "Carga da mola membrana tem que casar com o disco." },
    { iconeId: "componente.rolamento-embreagem", rotulo: "Rolamento de embreagem", nota: "Hidráulico ou mecânico; mudar com disco/platô." },
    { iconeId: "componente.volante-motor", rotulo: "Volante do motor", nota: "Pode ser bimassa ou rígido; retífica depende da origem." },
    { iconeId: "componente.cilindro-mestre", rotulo: "Cilindro mestre de embreagem", nota: "Hidráulico; nunca confundir com o do freio apesar do nome idêntico." },
    { iconeId: "componente.cilindro-auxiliar", rotulo: "Cilindro auxiliar (escravo)", nota: "Atuador do garfo da embreagem." },
    { iconeId: "componente.homocinetica", rotulo: "Junta homocinética", nota: "Externa (roda) ou interna (câmbio); ambas no semi-eixo." },
    { iconeId: "componente.semi-eixo", rotulo: "Semi-eixo", nota: "Conjunto com duas homocinéticas; esquerdo ≠ direito em muitos modelos." },
  ],
};

export const ARVORE_FREIOS: NoArvoreTecnica = {
  iconeId: "sistema.freios",
  rotulo: "Freios",
  nota: "Dianteiros normalmente disco; traseiros podem ser disco ou tambor. SKUs vêm por eixo.",
  filhos: [
    { iconeId: "componente.pastilha-freio", rotulo: "Pastilha de freio", nota: "Jogo por eixo; composição (cerâmica/semi-metálica) muda SKU." },
    { iconeId: "componente.disco-freio", rotulo: "Disco de freio", nota: "Ventilado ou sólido; diâmetro e número de furos definem SKU." },
    { iconeId: "componente.pinca-freio", rotulo: "Pinça de freio", nota: "Lado esquerdo ≠ direito; retífica acompanha reparo." },
    { iconeId: "componente.tambor-freio", rotulo: "Tambor de freio", nota: "Traseiro; diâmetro interno de desgaste é limite." },
    { iconeId: "componente.cilindro-mestre", rotulo: "Cilindro mestre de freio", nota: "Hidráulico; separado do servo-freio." },
    { iconeId: "componente.cilindro-auxiliar", rotulo: "Cilindro de roda (tambor)", nota: "Atua as sapatas; dois por eixo traseiro." },
    { iconeId: "componente.flexivel-freio", rotulo: "Flexível de freio", nota: "Mangueira trançada; comprimento e terminais definem SKU." },
  ],
};

export const ARVORE_ARREFECIMENTO: NoArvoreTecnica = {
  iconeId: "sistema.arrefecimento",
  rotulo: "Arrefecimento",
  nota: "Mantém o motor na temperatura certa. Fluido é consumível, não SKU catalogado aqui.",
  filhos: [
    { iconeId: "componente.radiador-core", rotulo: "Radiador", nota: "Colmeia + reservatório; capacidade varia por motor." },
    { iconeId: "componente.bomba-dagua", rotulo: "Bomba d'água", nota: "Mecânica ou elétrica; a mecânica acompanha correia dentada em muitos motores." },
    { iconeId: "componente.valvula-termostatica", rotulo: "Válvula termostática", nota: "Cápsula de cera; temperatura de abertura define SKU." },
    { iconeId: "componente.ventoinha", rotulo: "Eletroventilador", nota: "Conjunto motor + hélice + resistência; alguns modelos trocam como kit." },
    { iconeId: "componente.mangueira-arrefec", rotulo: "Mangueira", nota: "Superior/inferior; formato e comprimento são o que define SKU." },
  ],
};

export const ARVORE_ALIMENTACAO: NoArvoreTecnica = {
  iconeId: "sistema.alimentacao",
  rotulo: "Alimentação e injeção",
  nota: "Combustível e ar para a câmara. Compatibilidade exige motor correto, não só montadora/modelo.",
  filhos: [
    { iconeId: "componente.bico-injetor", rotulo: "Bico injetor", nota: "Vazão (cc/min) e perfil de jato definem SKU; combustível importa." },
    { iconeId: "componente.bomba-combustivel", rotulo: "Bomba de combustível", nota: "Elétrica (tanque) ou mecânica (motor); pressão de linha define SKU." },
    { iconeId: "componente.corpo-borboleta", rotulo: "Corpo de borboleta (TBI)", nota: "Borboleta motorizada ou de cabo; sensor TPS pode ser integrado." },
  ],
};

/** Lista oficial das árvores técnicas por sistema. Ordem segue a frequência
 * típica de venda de peças. Expandir aqui ao adicionar novos sistemas. */
export const ARVORES_SISTEMAS: readonly NoArvoreTecnica[] = [
  ARVORE_MOTOR,
  ARVORE_SUSPENSAO,
  ARVORE_TRANSMISSAO,
  ARVORE_FREIOS,
  ARVORE_ELETRICA,
  ARVORE_ARREFECIMENTO,
  ARVORE_ALIMENTACAO,
];

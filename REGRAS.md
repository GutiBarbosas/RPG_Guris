# Sistema D10 — regras da campanha

## Origem do conteúdo
- **Universo oficial de One Piece (Eiichiro Oda):** só os nomes e conceitos (raças, categorias de Akuma no Mi, três Haki, fraqueza à água e Kairouseki, nomes das frutas Gomu, Mera, Ushi e Bara).
- **Outros RPGs:** consultados apenas por resultados de busca (Pirates & Plunder, One Piece 5e Fan Project, Fruity Pirates, netbooks Daemon). Os livros não foram lidos por inteiro e nenhum texto, tabela ou matemática foi copiado. Não encontrei a adaptação "One Piece RPG — Sistema Daemon" nas buscas.
- **Regras originais deste projeto:** todos os números, classes, habilidades, custos, condições e fórmulas abaixo.

## Teste
D10 + modificador + proficiência ≥ dificuldade (6, 8, 11, 14, 17, 20) ou DEF. 10 natural sempre acerta; 1 natural sempre falha.
No ataque, crítico = +3 de dano; falha crítica = -2 DEF até o próximo turno.

## Criação
Base 10, 8 pontos (máx. 14), +2 da classe, +1 da raça (máx. 16). Teto na evolução: 18.
Modificador = (atributo − 10) / 2, arredondado para baixo.

## Derivados
- PV = base da classe + modCON × 2 + 2 × (nível − 1) + passivas/equipamento
- Vigor = base da classe + nível + maior entre modCON, modSAB e 0 + passivas/equipamento
- DEF = 7 + modDES + armadura (+1/+2/+3) + passivas
- Iniciativa = D10 + modDES + passivas
- Proficiência: 0 / +2 treinado / +4 especialista (nível 9). Não acumula.

## Dano
Base da arma (3 leve, 5 média, 7 pesada) + mod. do atributo (arma de fogo: metade) + metade da proficiência + passivas.
Técnica especial e golpes: dano da arma +2; avançados: +4.
Bônus em si mesmo não gastam a ação (um por turno). Atordoamento por ataque permite resistir (CON) e dá imunidade no turno seguinte.
Fim de combate: recupera metade do Vigor máximo e limpa condições. Cura soma metade do nível. Submerso também anula passivas da fruta.

## Ações (uma por turno)
Atacar · Habilidade (classe, raça, técnica, fruta, Haki) · Defender (-3 de dano, +2 Vigor) · Esquivar (+3 DEF) · Item. Depois, "Encerrar turno".

## Condições
| Condição | Efeito | Duração |
|---|---|---|
| Sangramento | 2 de dano por turno | 3 |
| Envenenamento | 2 de dano, -1 nas rolagens | 3 |
| Queimadura | 3 de dano | 2 |
| Atordoamento | perde o turno | 1 |
| Imobilização | -2 DEF, sem esquiva | 2 |
| Cansaço (Vigor zerado) | -2 nas rolagens | até descansar |
| Inconsciência (0 PV) | não age, -4 DEF | até ser curado |
| Submerso (usuário de fruta na água) | não age, -4 DEF | o mestre remove |
| Kairouseki | anula passivas e poderes da fruta, -2 | o mestre remove |

"Submerso" é aplicado pelo mestre; o sistema não verifica sozinho se o alvo tem fruta.

## Akuma no Mi e Haki
Uma fruta por personagem (trocar exige confirmação do mestre). Poderes nos níveis 1, 3, 5, 7, 10, 13, 16 e 20. Usuários não nadam.
Logia não é invulnerável: reduz 1 de dano e Haki atravessa.
Haki é concedido pelo mestre: Observação e Armamento do nível 3 (domínio 2 no 5, 3 no 7, 4 no 13, 5 no 17); Rei do nível 5 (7, 9, 15, 19).

## Progressão (níveis 1 a 20)
XP: 0, 150, 375, 700, 1100, 1500, 2000, 2600, 3300, 4000, 4800, 5600, 6500, 7400, 8400, 9400, 10500, 11600, 12800, 14000.
Todo nível: +2 PV, +1 Vigor, +1 ponto de técnica e um prêmio (tabela `premios_nivel`, ajustável no Supabase; o total acumula).
Nível 2 perícia · 3 técnica · 4, 8, 12 e 16 +2 pontos de atributo · 5 especialização · 6 habilidade · 7 técnica avançada · 9 especialista · 10 habilidade máxima · 11 e 19 perícia · 14 Técnica Suprema · 15 especialista · 18 Técnica Lendária.
Akuma no Mi: poderes nos níveis 1, 3, 5, 7, 10, 13, 16 (Despertar) e 20.
Haki de Armamento/Observação: domínios 1 a 5 nos níveis 3, 5, 7, 13 e 17. Rei: 5, 7, 9, 15 e 19.
Para resistir a condições, o nível do atacante conta só até 10.

| Nível | Prêmio | Nível | Prêmio |
|---|---|---|---|
| 2 | +1 Vigor | 12 | +1 DEF |
| 3 | +2 PV | 13 | +1 dano |
| 4 | +1 iniciativa | 14 | +2 PV, +1 Vigor |
| 5 | +1 Vigor | 15 | +1 ataque |
| 6 | +2 PV | 16 | +1 iniciativa |
| 7 | +1 cura | 17 | +1 dano |
| 8 | +1 Vigor | 18 | +1 DEF |
| 9 | +2 PV | 19 | +2 Vigor |
| 10 | +1 dano | 20 | +2 PV, +1 ataque, +1 dano |
| 11 | +1 Vigor | | |

O PV dos prêmios também é multiplicado pelo HP das lutas.

## Equipamentos
Ativos: 2 armas, 1 armadura, 2 anéis, 1 colar, 1 acessório. Bônus iguais **não somam** (vale o maior).
O banco recusa itens acima de +1 ataque, +2 dano, +1 DEF (armadura +3), +4 PV, +2 Vigor.

## Balanceamento
Rode `node scripts/simular.mjs` (modelo simplificado: não cobre todas as classes, frutas, raças e Haki).

## Reação e disputa de dados (013 e 014)
Dado maior é melhor. Quando um personagem é atacado, o jogador (ou o mestre) escolhe:
- Defender: D10 + Constituição; se o golpe entrar, −3 de dano (−5 se o dado der 8 ou mais).
- Desviar: D10 + Destreza + 2; imobilizado não pode. Desviou com 8 ou mais no dado: pode contra-atacar.

Contra-ataque: ataque básico normal, um por personagem por rodada, sem contra do contra.
Equipamentos e bônus de DEF somam na disputa. O ataque precisa ser maior (empate é da defesa); 10 natural do atacante acerta e 1 natural erra.

Esquiva do mestre (ativada na ficha, só pelo mestre): ao Desviar, tirando 3 ou mais escapa (80%), seja qual for o ataque.
Intervir: uma vez por rodada, esse personagem entra na frente de um aliado atacado e tenta a própria esquiva.

Monstros defendem sozinhos (D10 + DEF − 7). Ataque em área não pergunta: cada alvo rola D10 + Destreza, sem contra-ataque nem Intervir.
Vigor só é gasto em habilidades e Haki; defender e desviar não gastam nem recuperam.

## HP das lutas
O mestre define o multiplicador (1 a 15, começa em 3). Vale para vida de jogadores e inimigos, cura e dano por turno. O dano dos golpes não muda.

# Testes executados (29/12/2026, Bloco 1)

## Ambiente
PostgreSQL 16, PostgREST 12.2.3 (a API REST usada pelo Supabase), supabase-js 2.121.0, Chromium (Playwright),
Node 22. O `schema.sql` (sem alterações) e a migração 002 foram aplicados.

`tests/shim-supabase.sql` e `tests/gateway.mjs` **imitam** o Supabase Auth e os privilégios padrão do Supabase.

## Permissões, regras e build (`npm test`): 22/22
```
ok 1 - acesso: conta nova não lê nem cria nada
ok 2 - acesso: visitante sem login é recusado em todas as tabelas
ok 3 - banco: RLS ligado em todas as tabelas
ok 4 - mestre: promoção só pelo SQL Editor; papel não muda pela API
ok 5 - acesso: mestre libera e o limite de 5 jogadores vale
ok 6 - fichas: criação e isolamento entre jogadores
ok 7 - fichas: só campos liberados; mestre edita tudo
ok 8 - concorrência: versão antiga não grava por cima
ok 9 - campos personalizados
ok 10 - inventário
ok 11 - imagens: privadas por dono e não sequestráveis
ok 12 - monstros: somente o mestre
ok 13 - combate: início, participantes e iniciativa
ok 14 - combate: dano e cura atômicos, refletidos na ficha
ok 15 - dano: a mesma chave nunca aplica duas vezes
ok 16 - sussurro: só o mestre lê e grava; dono, outro jogador, inativo e visitante não
ok 17 - combate: encerrado vira histórico imutável
ok 18 - dano: repetição depois do combate encerrado não muda nada
ok 19 - sussurro: excluir a ficha apaga o registro
ok 20 - rolagens: faixas, total, privacidade e imutabilidade
ok 21 - persistência: nova sessão vê os dados; desativado perde tudo
ok 22 - config: recusa ausente e secreta; aceita pública
```

## Navegador: mestre (desktop) e jogadora (375 px) (`npm run test:e2e`): 35/35
```
ok 1 - cadastro e promoção do mestre
ok 2 - conta nova fica sem acesso
ok 3 - mestre libera o acesso e a jogadora cria a ficha
ok 4 - campos travados e menus do mestre ausentes para a jogadora
ok 5 - salvamento automático confirmado e persistido após recarregar
ok 6 - envio da imagem do personagem
ok 7 - alterações do mestre chegam à jogadora sem recarregar
ok 8 - vida máxima digitada com pausa não derruba a vida atual
ok 9 - redução abaixo da vida atual pede confirmação e pode ser cancelada
ok 10 - falha de conexão fica visível e o texto é mantido
ok 11 - conflito detectado, sem sobrescrita silenciosa
ok 12 - conflito resolvido por escolha explícita
ok 13 - gravação pendente é reenviada quando a conexão volta
ok 14 - campo personalizado: criar, liberar, preencher e sincronizar
ok 15 - campo personalizado renomeado
ok 16 - inventário: adicionar, editar e sincronizar
ok 17 - inventário: remover
ok 18 - cadastro de monstro com imagem
ok 19 - combate iniciado com personagem e dois monstros
ok 20 - iniciativa registrada e ordenada
ok 21 - conflito na iniciativa resolvido
ok 22 - histórico recebe só o texto concluído
ok 23 - condições, dano e cura sincronizados
ok 24 - dano com resposta perdida: repetir aplica uma única vez
ok 25 - dano com pedido que não chega: repetir aplica uma única vez
ok 26 - jogadora não vê segredos nem controles do mestre
ok 27 - acontecimentos, remover e adicionar inimigos
ok 28 - rolagem compartilhada com resultados, total, autor e horário
ok 29 - rolagem privada do mestre fica oculta
ok 30 - sem rolagem horizontal no celular (combate)
ok 31 - combate encerrado preservado no histórico
ok 32 - dano do combate persistido na ficha
ok 33 - sem rolagem horizontal no celular (ficha)
ok 34 - sair e entrar novamente mantém os dados
ok 35 - acesso revogado derruba a tela da jogadora
```

## Migração 002 sobre banco com dados (verificação manual, local)
Aplicada sobre um banco criado pelo `schema.sql` e já com ficha, item, monstro, combate e rolagem:
contagem e conteúdo de 9 tabelas idênticos antes e depois. As tabelas novas ficaram com RLS e sem acesso
para visitante. Uma segunda execução para no primeiro objeto já existente.

## NÃO testado
- Migração 002 em um Supabase real; `crypto.randomUUID` e os campos "sair ou Enter" em Safari/iPhone
  (tocar fora ou trocar de aplicativo pode não gravar até voltar ao campo).
- Projeto Supabase real: cadastro/login do Supabase Auth, confirmação de e-mail, renovação de sessão.
- **Realtime** do Supabase: nos testes a sincronização ocorreu pela releitura periódica (a cada 5 s).
- Publicação na Vercel (os cabeçalhos do `vercel.json`, inclusive a CSP, foram aplicados pelo servidor de teste).
- Firefox, Safari/iPhone e aparelhos físicos.
- Carga com 6 pessoas simultâneas e uso prolongado.

## Roteiro rápido após publicar (10 minutos, com duas contas)
1. Cadastrar mestre e um jogador; liberar o jogador.
2. Criar a ficha; editar; sair, entrar e conferir.
3. Mestre muda um atributo: deve aparecer para o jogador em 1–2 s (Realtime) ou até 5–30 s (releitura).
4. Enviar uma imagem; iniciar combate; aplicar dano; rolar dado privado e público.
5. No jogador, confirmar que não aparecem outras fichas, monstros nem a rolagem privada.

## Como repetir os testes
Linux com PostgreSQL (`PG_BIN` se não for a versão 16), o binário do PostgREST (`PGRST_BIN=/caminho/postgrest`),
Python com Playwright (`pip install playwright && playwright install chromium`):
```
npm install
npm test
npm run test:e2e
```

## Pendências e limitações
- Sem "esqueci a senha" e sem renomear jogador dentro do app (ver README).
- Uma ficha por jogador; um combate ativo por vez.
- Imagens guardadas no banco, reduzidas a até 512 px (GIF vira imagem parada).
- Na tela: últimas 100 rolagens, 200 acontecimentos do combate ativo e até 1000 por combate encerrado.
- Sem modo offline: o que não foi salvo se perde se a aba for fechada (o navegador avisa antes).
- Conflito é detectado por campo; botões como Dano/Cura somam no banco e não geram conflito.
- Sem exportação/backup pelo app. Contas pendentes indesejadas são apagadas no painel do Supabase.

- O ajuste de vida sem confirmação não sobrevive ao recarregar a página.
- "Rolar", "Adicionar item" e "Registrar" ainda podem duplicar se a resposta se perder (fora do Bloco 1).

## Sistema D10 (30/12/2026)
- `npm test`: 33/33 (banco, API e regras D10).
- `tests/e2e_d10.py`: 9/9, cinco execuções seguidas (computador e celular 375 px).
- Atualização sobre banco 002 com dados: ficha e itens idênticos após a 003; nenhuma função nova aberta a `anon`.
- `tests/e2e.py`: 35/35 com a interface nova em 29/12. Na rodada final, o ambiente deixou de simular queda de rede (o código original falha igual); os 30 cenários restantes passaram.
- Não testado: projeto Supabase real, Vercel, Realtime real e aparelhos físicos.

## Cena (005)
33 testes de banco/API e testes de tela aprovados em ambiente local (sem Supabase real e sem Realtime).

## Balões e criação em 4 passos (30/12/2026)
- `tests/e2e_d10.py`: 12/12. `tests/e2e.py`: 35/35 (uma rodada anterior falhou num passo de salvamento; a repetição passou).
- `npm test`: 32/33. A falha é `config.test.mjs`, que exige `public/js/config.js` (gerado no build, fora do pacote).
- Conta dos balões (PV, Vigor, DEF, iniciativa) comparada com o banco: 1600 comparações, 0 diferenças.
- Não testado: Supabase real, Vercel, Safari/iPhone e aparelhos físicos.

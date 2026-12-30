# Mesa de RPG (MVP)

1 mestre e até 5 jogadores. Abas **Personagem** e **Combate**. HTML, CSS e JavaScript sem framework,
Supabase (login, banco, sincronização) e Vercel (hospedagem). Sem servidor próprio.

## Configurar o Supabase
1. Crie um projeto novo em https://supabase.com.
2. **SQL Editor**: cole todo o `supabase/schema.sql` e execute **uma vez** (é para projeto vazio).
   Depois cole `supabase/migrations/002_bloco1.sql` e execute, também **uma vez**.
   Em um projeto que já tem o `schema.sql` aplicado, execute **só a migração**, antes de publicar o site novo.
3. **Authentication**: no provedor *Email*, desative **Confirm email**.
   O envio de e-mail padrão do Supabase só entrega para membros da equipe do projeto, então os jogadores
   não receberiam a confirmação. Contas novas continuam sem acesso até o mestre liberar.
   (Se preferir manter a confirmação, configure um SMTP próprio.)
4. Copie a **Project URL** e a chave **publishable** (ou a antiga **anon**).
   **Nunca** use a chave `secret` / `service_role` no site.

## Publicar na Vercel
1. Envie esta pasta para um repositório no GitHub e importe-o na Vercel (ou rode `npx vercel --prod` na pasta).
2. Em **Settings > Environment Variables**, crie `SUPABASE_URL` e `SUPABASE_ANON_KEY` (chave publishable ou anon).
3. Faça o deploy. O `vercel.json` já define o build, a pasta `public` e os cabeçalhos de segurança.
4. No Supabase, em **Authentication > URL Configuration**, ponha o endereço da Vercel em **Site URL**.

Se o seu Supabase usar domínio próprio (fora de `*.supabase.co`), acrescente-o ao `connect-src` em `vercel.json`.

## Primeiro uso
1. Abra o site, **Primeiro acesso**, e crie a sua conta (a do mestre).
2. No SQL Editor: `select public.promover_mestre('seu@email.com');` e recarregue o site.
3. Cada jogador cria a própria conta. Em **Personagem > Acessos**, clique em **Liberar acesso**
   (confirme no Discord que a conta é mesmo dele).
4. Jogador (ou mestre) clica em **Criar ficha**.
5. Com o grupo completo, desative **Allow new users to sign up** no Supabase.

## Regras de funcionamento
- Cada jogador tem **uma** ficha e só enxerga a própria. O mestre vê todas.
- Por padrão o jogador **não** edita nível, XP, os seis atributos, vida máxima e defesa. O mestre muda isso em
  *Campos da ficha que o jogador pode editar*.
- Um combate ativo por vez. Encerrado, vira histórico somente leitura.
- Jogadores veem nome, imagem, descrição, vida, iniciativa e condições dos participantes. Ataque, dano,
  defesa, habilidades e observações dos monstros são só do mestre.
- Dados são sorteados no banco. Rolagem privada só aparece para o mestre.
- Campos salvam sozinhos. "Salvo" significa confirmado pelo banco. Em conflito, você escolhe qual valor fica.
  Alterações não salvas ficam só na aba aberta: não a feche enquanto aparecer "NÃO SALVO".

## Bloco 1
- **Números** (ficha, monstros, inventário), **iniciativa** e **condições** só são gravados quando você sai do
  campo ou tecla Enter. Uma pausa na digitação não grava. Os demais textos continuam salvando sozinhos.
  Sair do campo grava o que estiver escrito, mesmo que você pretendesse continuar.
- Reduzir a vida máxima para menos que a vida atual pede confirmação.
- **Dano/Cura sem resposta do servidor:** aparece "Sem confirmação". Use **Tentar de novo** (não aplica duas
  vezes). Se recarregar a página ou usar **Descartar**, confira a vida e o histórico antes de repetir.
- **Sussurro do Mestre:** há apenas o armazenamento protegido (tabela `sussurros`), **ainda sem tela**.

## Manutenção
- **Projeto pausado:** no plano gratuito, o Supabase pausa projetos com pouca atividade por uma semana.
  Restaure pelo painel (há prazo para isso).
- **Senha esquecida:** não há recuperação no app. No SQL Editor (não testado neste ambiente):
  `update auth.users set encrypted_password = extensions.crypt('nova-senha', extensions.gen_salt('bf')) where email = 'x@y.com';`
- **Renomear um jogador:** `update public.perfis set nome = 'Nome' where email = 'x@y.com';`
- **Remover uma conta:** *Desativar* no app tira o acesso. Apagar em *Authentication > Users* exclui também a ficha.

## Estrutura
```
public/js/core/                  Supabase, DOM, salvamento, conflitos, imagens, sincronização
public/js/auth/                  autenticação e acessos
public/js/personagens/           ficha
public/js/campos-personalizados/ campos do mestre
public/js/inventario/            inventário
public/js/monstros/              monstros
public/js/combates/              combates e participantes
public/js/rolagens/              dados e histórico
public/js/vendor/supabase.js     supabase-js 2.121.0 (cópia local, sem CDN)
supabase/schema.sql              tabelas, RLS e funções
supabase/migrations/             mudanças posteriores, em ordem
tests/                           testes (ver TESTES.md)
```

## Evolução para mesa virtual (não implementada)
- `participantes` já é o elemento "em cena": uma futura tabela de tokens/posições pode referenciá-la.
- Mapas entram como tabela ligada a `combates`, com arquivos no Supabase Storage.
- Imagens estão isoladas em `core/imagens.js`; trocar para Storage não afeta as telas.

## Sistema D10 (migração 003)

1. Faça backup do banco.
2. No SQL Editor do Supabase, execute **uma vez** `supabase/migrations/003_sistema_d10.sql` inteiro (depois da 002).
3. Publique o site.

Fichas existentes continuam como estavam ("modo livre"). O mestre as converte em "Refazer personagem"; a versão anterior fica guardada na coluna `antes_d10`.
Regras e balanceamento em `REGRAS.md`. Para editar o conteúdo inicial: `scripts/catalogo.py` (antes de aplicar a 003).

Observação: "vida atual" e "dinheiro" continuam editáveis pelo jogador, como antes; o mestre desliga em "Campos da ficha que o jogador pode editar".

## Balanceamento (migração 004)
Faça backup e execute `supabase/migrations/004_balanceamento.sql` uma vez, depois da 003, antes de publicar o site.

A ficha tem balões (mouse ou toque no "?") que explicam para que serve cada número e de onde ele vem. A criação é em 4 passos. Só leitura/interface, sem migração.

## Cena do combate
Migração 005. Imagem ilustrativa na aba Combate: todos veem; só o mestre importa, arrasta e remove. Sem efeito nas regras.

006: cada jogador controla um único personagem na cena; o mestre edita todos.

.

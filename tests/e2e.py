"""Teste de ponta a ponta no navegador (rode: npm run test:e2e)."""
import re, struct, subprocess, sys, zlib
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

RAIZ = Path(__file__).resolve().parent.parent
URL = 'http://127.0.0.1:54400'
expect.set_options(timeout=12000)
erros, passos = [], 0
recusar, confirmacoes = [False], []

def ok(texto):
    global passos
    passos += 1
    print(f'ok {passos} - {texto}', flush=True)

def sql(comando):
    return subprocess.run(['psql', '-qAt', '-h', '127.0.0.1', '-p', '54329', '-U', 'postgres', '-c', comando], check=True, capture_output=True, text=True).stdout.strip()

def campo(escopo, rotulo):
    return escopo.locator('label.campo, label.marcar').filter(
        has=getattr(escopo, 'page', escopo).locator(':scope > span', has_text=re.compile(f'^{re.escape(rotulo)}$'))).filter(visible=True).first.locator('input, textarea')

def estado(entrada):
    return entrada.locator('xpath=..').locator('.estado')

def preencher(entrada, valor):
    entrada.fill(valor); entrada.blur(); expect(estado(entrada)).to_have_text('Salvo')

def botao(p, nome):
    return p.get_by_role('button', name=nome, exact=True)

def aba(p, nome):
    p.get_by_role('tab', name=nome).click()

def vigiar(p, quem):
    p.on('pageerror', lambda e: erros.append(f'{quem}: {e}'))
    def console(m):
        t = m.text
        # O Realtime não existe no ambiente de teste; a perda de rede é provocada de propósito.
        if m.type == 'error' and not any(x in t for x in ('WebSocket', 'ERR_INTERNET_DISCONNECTED', 'Failed to load resource')):
            erros.append(f'{quem}: {t}')
    p.on('console', console)
    def dialogo(d):
        if d.type == 'confirm':
            confirmacoes.append(d.message)
            d.dismiss() if recusar[0] else d.accept()
        elif d.type == 'beforeunload': d.accept()
        else: erros.append(f'{quem} alerta: {d.message}'); d.dismiss()
    p.on('dialog', dialogo)

def cadastrar(p, email, nome):
    p.goto(URL)
    p.locator('summary', has_text='Primeiro acesso').click()
    campo(p, 'E-mail').fill(email); campo(p, 'Senha').fill('senha-teste-1'); campo(p, 'Seu nome na mesa').fill(nome)
    botao(p, 'Criar conta').click()
    expect(p.get_by_text('Aguardando o mestre')).to_be_visible()

def main():
    gw = subprocess.Popen(['node', str(RAIZ / 'tests/gateway.mjs')], stdout=subprocess.PIPE, text=True, cwd=RAIZ)
    assert 'PRONTO' in gw.stdout.readline()
    png = Path('/tmp/rpg-retrato.png')
    def bloco(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    png.write_bytes(b'\x89PNG\r\n\x1a\n' + bloco(b'IHDR', struct.pack('>IIBBBBB', 64, 64, 8, 2, 0, 0, 0))
                    + bloco(b'IDAT', zlib.compress((b'\x00' + b'\x80\x40\x20' * 64) * 64)) + bloco(b'IEND', b''))
    try:
        with sync_playwright() as pw:
            nav = pw.chromium.launch()
            cm = nav.new_context(viewport={'width': 1200, 'height': 900})
            cj = nav.new_context(viewport={'width': 375, 'height': 740}, is_mobile=True, has_touch=True)
            m, j = cm.new_page(), cj.new_page()
            vigiar(m, 'mestre'); vigiar(j, 'jogadora')

            cadastrar(m, 'mestre@t.dev', 'Mestre'); sql("select public.promover_mestre('mestre@t.dev')"); m.reload()
            expect(m.get_by_role('tab', name='Personagem')).to_be_visible(); ok('cadastro e promoção do mestre')
            cadastrar(j, 'ana@t.dev', 'Ana'); ok('conta nova fica sem acesso')
            m.locator('summary', has_text='Acessos').click(); botao(m, 'Liberar acesso').click()
            expect(botao(m, 'Desativar')).to_be_visible()
            botao(j, 'Verificar de novo').click(); botao(j, 'Criar ficha').click()
            expect(campo(j, 'Nome')).to_have_value('Novo personagem'); ok('mestre libera o acesso e a jogadora cria a ficha')

            expect(campo(j, 'Força')).not_to_be_editable(); expect(campo(j, 'Nível')).not_to_be_editable()
            expect(j.locator('summary', has_text='Campos personalizados')).to_have_count(0); ok('campos travados e menus do mestre ausentes para a jogadora')
            preencher(campo(j, 'Nome'), 'Aria'); preencher(campo(j, 'Raça'), 'Elfa'); j.get_by_role('tab', name='História').click(); preencher(campo(j, 'História'), 'Nasceu no porto.')
            j.reload(); expect(campo(j, 'Nome')).to_have_value('Aria'); expect(campo(j, 'História')).to_have_value('Nasceu no porto.')
            ok('salvamento automático confirmado e persistido após recarregar')
            j.locator('input[type=file]').first.set_input_files(str(png))
            expect(j.locator('img.retrato')).to_be_visible(); ok('envio da imagem do personagem')

            preencher(campo(m, 'Força'), '18'); preencher(campo(m, 'Vida máxima'), '30'); preencher(campo(m, 'Vida atual'), '30')
            expect(campo(j, 'Força')).to_have_value('18'); expect(campo(j, 'Vida atual')).to_have_value('30')
            ok('alterações do mestre chegam à jogadora sem recarregar')

            vida = lambda: sql('select vida_atual || \'/\' || vida_max from public.personagens')
            mx = campo(m, 'Vida máxima')
            mx.fill(''); mx.press_sequentially('6'); m.wait_for_timeout(1500)
            assert vida() == '30/30', vida()
            mx.evaluate("el => el.dispatchEvent(new Event('blur'))"); m.wait_for_timeout(800)  # troca de janela
            assert vida() == '30/30', vida()
            mx.press_sequentially('0'); mx.press('Enter'); expect(estado(mx)).to_have_text('Salvo')
            assert vida() == '30/60', vida()
            ok('vida máxima digitada com pausa não derruba a vida atual')
            recusar[0] = True; mx.fill('5'); mx.blur(); expect(estado(mx)).to_have_text('Alteração cancelada.')
            expect(mx).to_have_value('60'); assert vida() == '30/60'; recusar[0] = False
            assert 'menor que a vida atual (30)' in confirmacoes[-1]
            ok('redução abaixo da vida atual pede confirmação e pode ser cancelada')
            preencher(mx, '30'); expect(campo(j, 'Vida máxima')).to_have_value('30')

            cj.set_offline(True)
            j.get_by_role('tab', name='História').click(); m.get_by_role('tab', name='História').click()
            h = campo(j, 'História'); h.fill('Versão da jogadora'); h.blur()
            expect(estado(h)).to_contain_text('NÃO SALVO'); ok('falha de conexão fica visível e o texto é mantido')
            preencher(campo(m, 'História'), 'Versão do mestre')
            cj.set_offline(False)
            expect(estado(h)).to_contain_text('Outra pessoa mudou para: Versão do mestre')
            expect(h).to_have_value('Versão da jogadora'); ok('conflito detectado, sem sobrescrita silenciosa')
            botao(j, 'Manter o meu').click(); expect(estado(h)).to_have_text('Salvo')
            expect(campo(m, 'História')).to_have_value('Versão da jogadora'); ok('conflito resolvido por escolha explícita')
            cj.set_offline(True); r = campo(j, 'Raça'); r.fill('Meio-elfa'); r.blur(); expect(estado(r)).to_contain_text('NÃO SALVO')
            cj.set_offline(False); expect(estado(r)).to_have_text('Salvo'); ok('gravação pendente é reenviada quando a conexão volta')

            m.locator('summary', has_text='Campos personalizados').click()
            m.get_by_placeholder('Nome do novo campo').fill('Sanidade'); m.get_by_label('Tipo').select_option('numero'); botao(m, 'Criar campo').click()
            expect(campo(j, 'Sanidade')).not_to_be_editable()
            def_campo = m.locator('details', has=m.locator('summary', has_text='Campos personalizados')).locator('.cartao').first
            campo(def_campo, 'Jogador pode editar').check()
            expect(campo(j, 'Sanidade')).to_be_editable()
            preencher(campo(j, 'Sanidade'), '7'); expect(campo(m, 'Sanidade')).to_have_value('7'); ok('campo personalizado: criar, liberar, preencher e sincronizar')
            preencher(campo(def_campo, 'Nome'), 'Lucidez'); expect(campo(j, 'Lucidez')).to_have_value('7'); ok('campo personalizado renomeado')

            j.get_by_role('tab', name='Inventário').click(); m.get_by_role('tab', name='Inventário').click()
            j.get_by_placeholder('Nome do item').fill('Corda'); botao(j, 'Adicionar item').click()
            expect(campo(j, 'Item')).to_have_value('Corda'); preencher(campo(j, 'Qtd.'), '3'); campo(j, 'Equipado').check()
            expect(campo(m, 'Qtd.')).to_have_value('3'); expect(campo(m, 'Equipado')).to_be_checked(); ok('inventário: adicionar, editar e sincronizar')
            j.get_by_placeholder('Nome do item').fill('Lixo'); botao(j, 'Adicionar item').click()
            itens = j.locator('section', has_text='Inventário').locator('.cartao')
            expect(itens).to_have_count(2); itens.nth(1).get_by_role('button', name='Remover').click(); expect(itens).to_have_count(1); ok('inventário: remover')

            aba(m, 'Combate'); aba(j, 'Combate')
            m.locator('summary', has_text='Monstros').click()
            m.get_by_placeholder('Nome do novo monstro').fill('Goblin'); botao(m, 'Cadastrar monstro').click()
            m.locator('summary', has_text='Goblin').click()
            gob = m.locator('details.cartao', has=m.locator('summary', has_text='Goblin'))
            preencher(campo(gob, 'Vida máxima'), '7'); preencher(campo(gob, 'Vida atual'), '7'); preencher(campo(gob, 'Observações (privado)'), 'SEGREDO-XYZ')
            gob.locator('input[type=file]').set_input_files(str(png)); expect(gob.locator('img.retrato')).to_be_visible(); ok('cadastro de monstro com imagem')

            campo(m, 'Goblin (quantidade)').fill('2'); m.get_by_placeholder('Nome do combate').fill('Emboscada'); botao(m, 'Iniciar combate').click()
            cartoes = j.locator('.participante'); expect(cartoes).to_have_count(3); ok('combate iniciado com personagem e dois monstros')
            def cartao(p, nome): return p.locator('.participante', has=p.locator('strong', has_text=re.compile(f'^{nome}$')))
            preencher(campo(cartao(m, 'Aria'), 'Iniciativa'), '15'); preencher(campo(cartao(m, 'Goblin 2'), 'Iniciativa'), '18'); preencher(campo(cartao(m, 'Goblin'), 'Iniciativa'), '4')
            expect(cartoes.locator('strong')).to_have_text(['Goblin 2', 'Aria', 'Goblin']); ok('iniciativa registrada e ordenada')
            ini = campo(cartao(m, 'Aria'), 'Iniciativa')
            cm.set_offline(True); ini.fill('16'); ini.blur(); expect(estado(ini)).to_contain_text('NÃO SALVO')
            sql("update public.participantes set iniciativa = 17 where nome = 'Aria'"); cm.set_offline(False)
            expect(estado(ini)).to_contain_text('Outra pessoa mudou para: 17')
            cartao(m, 'Aria').get_by_role('button', name='Manter o meu').click(); expect(estado(ini)).to_have_text('Salvo')
            expect(cartao(j, 'Aria')).to_contain_text('Iniciativa 16'); ok('conflito na iniciativa resolvido')
            cond = campo(cartao(m, 'Aria'), 'Condições e efeitos')
            registros = lambda: sql("select coalesce(string_agg(texto, ' | ' order by id), '') from public.eventos_combate where texto like '%condições%'")
            cond.press_sequentially('enven'); m.wait_for_timeout(1500); assert registros() == '', registros()
            cond.press_sequentially('enada  '); cond.blur(); expect(estado(cond)).to_have_text('Salvo')
            assert registros() == 'Aria: condições/efeitos: envenenada', registros()
            expect(cartao(j, 'Aria')).to_contain_text('envenenada'); ok('histórico recebe só o texto concluído')
            def acao(nome, pontos, rotulo):
                c = cartao(m, nome); c.get_by_placeholder('Pontos').fill(pontos); c.get_by_role('button', name=rotulo).click()
            acao('Aria', '8', 'Dano'); expect(cartao(j, 'Aria')).to_contain_text('Vida 22/30')
            acao('Aria', '3', 'Cura'); expect(cartao(j, 'Aria')).to_contain_text('Vida 25/30')
            acao('Goblin', '5', 'Dano'); expect(cartao(j, 'Goblin')).to_contain_text('Vida 2/7'); ok('condições, dano e cura sincronizados')
            aria = cartao(m, 'Aria'); pontos = aria.get_by_placeholder('Pontos')
            vida_aria = lambda: sql("select vida_atual from public.participantes where nome = 'Aria'")
            def perder_resposta(rota): rota.fetch(); rota.abort()
            for nome_caso, falha, apos_falha in (('resposta perdida', perder_resposta, '23'), ('pedido que não chega', lambda r: r.abort(), '25')):
                m.route('**/rpc/ajustar_vida_unica', falha)
                pontos.fill('2'); aria.get_by_role('button', name='Dano').click()
                expect(aria.get_by_text('Sem confirmação: dano de 2.')).to_be_visible()
                assert vida_aria() == apos_falha, vida_aria()
                m.unroute('**/rpc/ajustar_vida_unica')
                aria.get_by_role('button', name='Tentar de novo').click()
                expect(aria.get_by_text('Sem confirmação')).to_have_count(0); expect(pontos).to_have_value('')
                assert vida_aria() == '23', vida_aria()
                ok(f'dano com {nome_caso}: repetir aplica uma única vez')
                acao('Aria', '2', 'Cura'); expect(cartao(j, 'Aria')).to_contain_text('Vida 25/30')

            assert 'SEGREDO-XYZ' not in j.content(); expect(j.locator('summary', has_text='Monstros')).to_have_count(0)
            expect(botao(j, 'Encerrar combate')).to_have_count(0); ok('jogadora não vê segredos nem controles do mestre')
            m.get_by_placeholder('Acontecimento relevante').fill('A ponte desabou.'); botao(m, 'Registrar').click()
            expect(j.get_by_text('A ponte desabou.')).to_be_visible()
            cartao(m, 'Goblin 2').get_by_role('button', name='Remover').click(); expect(cartoes).to_have_count(2)
            m.get_by_label('Adicionar participante').select_option(label='Monstro: Goblin'); botao(m, 'Adicionar ao combate').click()
            expect(cartoes).to_have_count(3); ok('acontecimentos, remover e adicionar inimigos')

            j.get_by_label('Dado', exact=True).select_option('6'); campo(j, 'Quantidade').fill('3'); campo(j, 'Modificador').fill('2'); botao(j, 'Rolar').click()
            linha = m.locator('.historico li', has_text='3D6'); expect(linha).to_contain_text('Ana')
            nums = re.search(r'\[(.+)\] \+ 2 = (\d+)', linha.inner_text())
            assert sum(map(int, nums[1].split(', '))) + 2 == int(nums[2]); ok('rolagem compartilhada com resultados, total, autor e horário')
            m.get_by_label('Privada').check(); botao(m, 'Rolar').click(); expect(m.locator('.historico li', has_text='(privada)')).to_have_count(1)
            botao(j, 'Rolar').click(); expect(j.locator('.historico li', has_text='Ana')).to_have_count(2)
            expect(j.locator('.historico li', has_text='Mestre')).to_have_count(0); ok('rolagem privada do mestre fica oculta')

            for p, n in ((m, 'mestre-combate'), (j, 'jogadora-combate')):
                p.screenshot(path=f'/tmp/rpg-{n}.png', full_page=True)
            assert j.evaluate('document.documentElement.scrollWidth') <= 375; ok('sem rolagem horizontal no celular (combate)')
            botao(m, 'Encerrar combate').click(); expect(j.get_by_text('Nenhum combate em andamento.')).to_be_visible()
            j.locator('summary', has_text='Combates encerrados').click(); j.locator('summary', has_text='Emboscada').click()
            expect(j.get_by_text('A ponte desabou.')).to_be_visible(); expect(j.locator('li', has_text='Aria: vida 25/30')).to_be_visible()
            ok('combate encerrado preservado no histórico')

            aba(j, 'Personagem'); expect(campo(j, 'Vida atual')).to_have_value('25'); ok('dano do combate persistido na ficha')
            j.screenshot(path='/tmp/rpg-jogadora-ficha.png', full_page=True)
            assert j.evaluate('document.documentElement.scrollWidth') <= 375; ok('sem rolagem horizontal no celular (ficha)')
            botao(j, 'Sair').click(); campo(j, 'E-mail').fill('ana@t.dev'); campo(j, 'Senha').fill('senha-teste-1'); botao(j, 'Entrar').click()
            expect(campo(j, 'Nome')).to_have_value('Aria'); ok('sair e entrar novamente mantém os dados')
            aba(m, 'Personagem'); botao(m, 'Desativar').click(); expect(j.get_by_text('Aguardando o mestre')).to_be_visible(); ok('acesso revogado derruba a tela da jogadora')
            m.screenshot(path='/tmp/rpg-mestre-ficha.png', full_page=True)
    finally:
        if erros: print('Avisos do navegador:', erros, flush=True)
        gw.terminate()
    if erros:
        print('ERROS NO NAVEGADOR:\n' + '\n'.join(erros)); sys.exit(1)
    print(f'\n{passos} verificações aprovadas, nenhum erro inesperado no navegador.')

main()

"""Tela única de batalha (021 -> 022). Teste de ponta a ponta no navegador (rode: npm run test:e2e)."""
import re, struct, subprocess, sys, zlib
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

RAIZ = Path(__file__).resolve().parent.parent
URL = 'http://127.0.0.1:54400'
expect.set_options(timeout=12000)
erros, passos, alertas = [], 0, []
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
        else: alertas.append(d.message); d.dismiss()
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
    try:
        with sync_playwright() as pw:
            nav = pw.chromium.launch()
            m = nav.new_context(viewport={'width': 1270, 'height': 900}).new_page()
            j = nav.new_context(viewport={'width': 1270, 'height': 800}).new_page()
            vigiar(m, 'mestre'); vigiar(j, 'jogadora')
            cadastrar(m, 'mestre@t.dev', 'Mestre'); sql("select public.promover_mestre('mestre@t.dev')"); m.reload()
            cadastrar(j, 'ana@t.dev', 'Ana')
            m.locator('summary', has_text='Acessos').click(); botao(m, 'Liberar acesso').click()
            expect(botao(m, 'Desativar')).to_be_visible()
            botao(j, 'Verificar de novo').click(); botao(j, 'Criar ficha').click()
            j.get_by_role('button', name=re.compile('^Espadachim')).click()
            expect(j.get_by_text('Corte Cruzado')).to_be_visible(); j.screenshot(path='/tmp/d10-passo1.png', full_page=True)
            botao(j, 'Continuar →').click(); j.get_by_role('button', name=re.compile('^Mink')).click(); botao(j, 'Continuar →').click()
            expect(botao(j, 'Continuar →')).to_be_disabled()
            botao(j, 'Sugestão para Espadachim').click(); expect(j.get_by_text('Todos os pontos usados')).to_be_visible()
            expect(j.get_by_role('button', name='Pôr 1 em Força')).to_be_disabled()
            j.locator('.criacao').get_by_role('button', name='Explicar Força').click(); expect(j.locator('.balao')).to_contain_text('+2 da classe Espadachim')
            j.screenshot(path='/tmp/d10-passo3.png'); j.keyboard.press('Escape'); expect(j.locator('.balao')).to_be_hidden()
            botao(j, 'Continuar →').click(); j.screenshot(path='/tmp/d10-passo4.png', full_page=True)
            botao(j, 'Confirmar personagem').click()
            aba(j, 'Dados'); expect(campo(j, 'Força')).to_have_value('16'); expect(campo(j, 'Classe')).to_have_value('Espadachim')
            expect(campo(j, 'Força')).not_to_be_editable(); ok('jogadora monta o personagem e os números são calculados')

            aba(m, 'Combate'); aba(j, 'Combate')
            m.locator('summary', has_text='Monstros').click()
            m.get_by_placeholder('Nome do novo monstro').fill('Pirata'); botao(m, 'Cadastrar monstro').click(); m.wait_for_timeout(800)
            sql('update public.monstros set vida_max=200, vida_atual=200')
            expect(m.get_by_label('Pirata (quantidade)')).to_be_visible()
            m.get_by_role('button', name='Sprite de Novo personagem').click(); m.locator('dialog.escolha button[title="Lutador"]').click()
            m.get_by_role('button', name='Sprite de Pirata', exact=True).click(); expect(m.locator('dialog.escolha')).to_be_visible()
            m.screenshot(path='/tmp/t-escolha.png')
            m.locator('dialog.escolha button[title="Capitão"]').click(); expect(m.locator('dialog.escolha')).to_be_hidden()
            m.get_by_label('Pirata (quantidade)').fill('7'); botao(m, '⚔ Começar batalha').click(); m.wait_for_timeout(600)
            assert any('no máximo 6' in x for x in alertas), alertas; alertas.clear(); ok('limite de inimigos avisado')
            m.get_by_label('Pirata (quantidade)').fill('3'); m.screenshot(path='/tmp/t-preparo.png', full_page=True)
            botao(m, '⚔ Começar batalha').click()
            for p in (m, j): expect(p.locator('.arena .lutador')).to_have_count(4, timeout=20000)
            ok('batalha abre para mestre e jogadora com todos os lutadores')
            def alturas(p):
                esperar(p, "[...document.querySelectorAll('.lutador img')].every(i => i.complete && i.naturalWidth)")
                return p.evaluate("[...document.querySelectorAll('.lutador img')].map(i => Math.round(i.getBoundingClientRect().height))")
            a = alturas(m); assert max(a) - min(a) <= 1, a; ok(f'sprites prontos com a mesma altura {a}')
            # importado pequeno e com muita sobra transparente
            Path('/tmp/pequeno.png').write_bytes(png(300, 300, (130, 200, 170, 240)))
            botao(j, '⚙ Opções').click(); botao(j, 'Meu personagem').click()
            j.get_by_label('Importar sprite (PNG)').set_input_files('/tmp/pequeno.png')
            expect(j.locator('dialog.escolha')).to_be_hidden()
            src = lambda p: p.locator('.lutador[data-nome="Novo personagem"] img').get_attribute('data-origem')
            esperar(m, "document.querySelector('.lutador[data-nome=\"Novo personagem\"] img').dataset.origem.startsWith('data:')")
            m.wait_for_timeout(500); a = alturas(m); assert max(a) - min(a) <= 1, a; ok(f'importado com sobra fica na mesma altura {a}')
            botao(m, 'Rolar iniciativa (D10)').click(); expect(m.locator('.rodada')).to_have_text('Rodada 1')
            sql("update public.participantes set vida_max=200, vida_atual=200")
            sql("update public.combates set vez=(select id from public.participantes where nome='Novo personagem'), agiu=false")
            j.reload(); aba(j, 'Combate')
            menu = j.locator('.arena .menu')
            for n in ('Atacar', 'Habilidade', 'Item', 'Encerrar turno'): expect(menu.get_by_role('button', name=n, exact=True)).to_be_visible()
            menu.get_by_role('button', name='Habilidade', exact=True).click(); expect(j.locator('.arena .sub button').first).to_be_visible()
            expect(j.locator('.arena .sub').first).to_contain_text('Sem Haki')
            j.screenshot(path='/tmp/t-jogadora.png')
            j.locator('.lutador[data-nome="Pirata 2"]').click()
            menu.get_by_role('button', name='Atacar', exact=True).click()
            expect(j.locator('.arena .ultimo')).to_contain_text('Pirata 2', timeout=15000); ok('jogadora ataca o alvo marcado')
            menu.get_by_role('button', name='Encerrar turno', exact=True).click()
            sql("update public.combates set vez=(select id from public.participantes where nome='Pirata'), agiu=false")
            m.reload(); aba(m, 'Combate')
            m.locator('.lutador[data-nome="Novo personagem"]').click()
            m.locator('.arena .menu').get_by_role('button', name='Atacar', exact=True).click()
            expect(j.locator('.arena .reacao')).to_be_visible(timeout=15000)
            j.screenshot(path='/tmp/t-reacao.png')
            j.locator('.arena .reacao').get_by_role('button', name=re.compile('^Defender')).click()
            expect(j.locator('.arena .reacao')).to_be_hidden(timeout=15000); ok('monstro ataca, jogadora reage na própria tela')
            expect(j.locator('.mesa-d10').first).to_be_visible(timeout=8000); j.screenshot(path='/tmp/t-dado.png'); ok('dado rola na tela')
            botao(m, '⚙ Mestre').click(); botao(m, '↩ Desfazer última jogada').click(); expect(m.locator('.arena .reacao')).to_be_visible(); ok('desfazer volta à reação')
            botao(m, 'Cancelar ataque').click(); expect(m.locator('.arena .reacao')).to_be_hidden()
            m.wait_for_timeout(1500); m.screenshot(path='/tmp/t-mestre.png')
            m.set_viewport_size({'width': 1366, 'height': 700}); m.locator('.arena').scroll_into_view_if_needed(); m.wait_for_timeout(300); m.screenshot(path='/tmp/t-notebook.png')
            # virar: o mestre marca e espelha; a jogadora vira o próprio boneco
            def virado(p, nome): return p.locator(f'.lutador[data-nome="{nome}"] img').evaluate('i => i.style.transform')
            m.locator('.lutador[data-nome="Pirata 3"]').click(); antes = virado(m, 'Pirata 3')
            botao(m, '↔ Virar o marcado').click()
            esperar(m, f"document.querySelector('.lutador[data-nome=\"Pirata 3\"] img').style.transform !== '{antes}'")
            j.reload(); aba(j, 'Combate'); expect(j.locator('.arena .lutador')).to_have_count(4)
            esperar(j, f"document.querySelector('.lutador[data-nome=\"Pirata 3\"] img').style.transform !== '{antes}'"); ok('mestre vira o sprite e todos veem')
            antes = virado(j, 'Novo personagem')
            botao(j, '⚙ Opções').click(); botao(j, '↔ Virar meu boneco').click()
            esperar(j, f"document.querySelector('.lutador[data-nome=\"Novo personagem\"] img').style.transform !== '{antes}'"); ok('jogadora vira o próprio boneco')
            for w, hh in ((1366, 657), (1920, 960)):
                j.set_viewport_size({'width': w, 'height': hh}); j.wait_for_timeout(400)
                r = j.evaluate("(() => { const b = document.querySelector('.arena').getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; })()")
                assert r[0] >= 0 and r[1] >= 0 and r[2] <= w + 1 and r[3] <= hh + 1, r
                j.screenshot(path=f'/tmp/t-cheia-{w}.png')
            ok('batalha inteira cabe na janela sem rolagem')
            if j.locator('.arena .opcoes').is_hidden(): botao(j, '⚙ Opções').click()
            botao(j, 'Ver painéis e abas').click()
            expect(j.get_by_role('tab', name='Personagem')).to_be_visible(); botao(j, '⛶ Voltar à tela de batalha').click(); ok('sai e volta da tela de batalha')
            botao(m, '⚙ Mestre').click() if m.locator('.arena .opcoes').is_hidden() else None
            botao(m, 'Ver painéis e abas').click()
            m.locator('summary', has_text='Painel do mestre').click(); m.locator('summary', has_text='Encerrar combate').click()
            botao(m, 'Encerrar combate').click(); expect(j.get_by_text('Nenhum combate em andamento.')).to_be_visible(timeout=15000)
            expect(j.locator('.arena')).to_be_hidden(); ok('encerrar combate esconde a tela')
    finally:
        if erros: print('Avisos do navegador:', erros, flush=True)
        gw.terminate()
    if erros:
        print('ERROS NO NAVEGADOR:\n' + '\n'.join(erros)); sys.exit(1)
    print(f'\n{passos} verificações aprovadas, nenhum erro inesperado no navegador.')

def esperar(p, expr):
    for _ in range(200):
        if p.evaluate(expr): return
        p.wait_for_timeout(100)
    raise AssertionError('não aconteceu: ' + expr)

def png(w, h, caixa):
    x0, x1, y0, y1 = caixa
    linhas = b''.join(b'\x00' + b''.join(bytes((200, 40, 40, 255)) if x0 <= x < x1 and y0 <= y < y1 else bytes(4) for x in range(w)) for y in range(h))
    bloco = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    return b'\x89PNG\r\n\x1a\n' + bloco(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + bloco(b'IDAT', zlib.compress(linhas)) + bloco(b'IEND', b'')

main()

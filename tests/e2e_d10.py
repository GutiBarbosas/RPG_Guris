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
    try:
        with sync_playwright() as pw:
            nav = pw.chromium.launch()
            m = nav.new_context(viewport={'width': 1270, 'height': 900}).new_page()
            j = nav.new_context(viewport={'width': 375, 'height': 740}, is_mobile=True, has_touch=True).new_page()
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
            assert j.evaluate('document.documentElement.scrollWidth') <= 375
            botao(j, 'Confirmar personagem').click()
            expect(campo(j, 'Força')).to_have_value('16'); expect(campo(j, 'Classe')).to_have_value('Espadachim')
            expect(campo(j, 'Força')).not_to_be_editable(); ok('jogadora monta o personagem e os números são calculados')
            j.reload(); expect(campo(j, 'Força')).to_have_value('16'); expect(j.locator('.vigor')).to_be_visible(); ok('persiste após recarregar')
            j.get_by_role('button', name=re.compile('^Espadas')).click(); expect(j.locator('.resultado').filter(has_text='D10')).to_be_visible(); ok('teste de perícia rola D10')
            aba(m, 'Mestre')
            m.get_by_label('XP a conceder').fill('250'); botao(m, 'Conceder XP').click(); expect(campo(m, 'Nível')).to_have_value('3')
            m.get_by_label('Akuma no Mi').select_option('mera'); botao(m, 'Definir fruta').click()
            m.get_by_label('Haki a ensinar').select_option('armamento'); botao(m, 'Definir Haki').click()
            for e in ('katana', 'colete', 'carne'):
                m.get_by_label('Equipamento do catálogo').select_option(e); botao(m, 'Conceder equipamento').click(); m.wait_for_timeout(500)
            ok('mestre concede XP, fruta, Haki e equipamentos')
            aba(j, 'Habilidades'); expect(j.get_by_text('Punho de Fogo')).to_be_visible(); expect(j.get_by_text('Revestimento', exact=True)).to_be_visible()
            j.get_by_label('Nova perícia treinada').select_option('medicina'); botao(j, 'Escolher').click()
            expect(j.get_by_role('button', name=re.compile('^Medicina .*★'))).to_be_visible(); ok('habilidades aparecem e a jogadora evolui')
            aba(j, 'Inventário')
            marcados = j.get_by_label('Equipado')
            expect(marcados).to_have_count(3); marcados.nth(0).check(); marcados.nth(1).check()
            expect(campo(j, 'Defesa')).to_have_value(str(7 + 1 + 1)); ok('equipar altera a defesa')
            aba(m, 'Inventário')
            for nome in ('Força', 'Destreza', 'Constituição', 'Vida máxima', 'Defesa', 'Vigor', 'Iniciativa', 'Espadas'):
                m.get_by_role('button', name=f'Explicar {nome}', exact=True).click()
                expect(m.locator('.balao')).to_be_visible(); expect(m.locator('.balao')).not_to_contain_text('outros ajustes'); m.keyboard.press('Escape')
            m.get_by_role('button', name='Explicar Defesa').click(); expect(m.locator('.balao')).to_contain_text('+1 Colete leve')
            m.screenshot(path='/tmp/d10-balao-pc.png'); m.keyboard.press('Escape')
            m.mouse.move(0, 0); m.locator('label.campo.tem-balao', has=m.locator('span', has_text=re.compile('^Força$'))).hover()
            expect(m.locator('.balao')).to_contain_text('Serve para'); m.wait_for_timeout(600); expect(m.locator('.balao')).to_be_visible(); m.screenshot(path='/tmp/d10-hover.png'); m.mouse.move(0, 0)
            ok('balões mostram a origem dos bônus, por clique e ao passar o mouse')
            aba(m, 'Combate'); aba(j, 'Combate')
            expect(m.locator('.cena img')).to_have_count(7); expect(j.locator('.cena img')).to_have_count(7)
            expect(j.get_by_label('Importar inimigo')).to_have_count(0)
            meu = j.get_by_label('Meu personagem (PNG)')
            meu.set_input_files(str(RAIZ / 'public/img/cena/nami.webp')); expect(m.locator('.cena img')).to_have_count(8, timeout=15000)
            meu.set_input_files(str(RAIZ / 'public/img/cena/zoro.webp')); expect(m.locator('.cena img[alt="zoro.webp"]')).to_have_count(1, timeout=15000)
            expect(m.locator('.cena img')).to_have_count(8)
            def pos(): return sql("select x::text || ';' || y::text from public.cena_pecas where dono_id is not null")
            def arrastar(loc):
                loc.scroll_into_view_if_needed(); c = loc.bounding_box()
                j.mouse.move(c['x']+c['width']/2, c['y']+c['height']/2); j.mouse.down(); j.mouse.move(c['x']+c['width']/2+40, c['y']+c['height']/2, steps=4); j.mouse.up(); j.wait_for_timeout(1000)
            antes = pos(); arrastar(j.locator('.cena img[alt="zoro.webp"]')); assert pos() != antes
            outros = "select string_agg(x::text, ',' order by id) from public.cena_pecas where dono_id is null"
            antes = sql(outros); arrastar(j.locator('.cena img[alt="Capitao"]')); assert sql(outros) == antes
            botao(j, 'Remover meu personagem').click(); expect(m.locator('.cena img')).to_have_count(7, timeout=15000)
            ok('jogadora controla só um personagem, o próprio')
            alvo = m.locator('.cena img[alt="Luffy"]'); alvo.scroll_into_view_if_needed(); b = alvo.bounding_box()
            m.mouse.move(b['x']+b['width']/2, b['y']+b['height']/2); m.mouse.down(); m.mouse.move(b['x']+b['width']/2+90, b['y']+b['height']/2, steps=4); m.mouse.up()
            expect(m.get_by_role('button', name='Remover selecionado')).to_be_enabled()
            m.get_by_label('Importar inimigo').set_input_files(str(RAIZ / 'public/img/cena/p1.webp'))
            expect(m.locator('.cena img')).to_have_count(8)
            j.reload(); aba(j, 'Combate'); expect(j.locator('.cena img')).to_have_count(8)
            m.locator('.cena').screenshot(path='/tmp/cena.png')
            assert all(m.locator(".cena img").nth(k).evaluate("i => i.naturalWidth > 0") for k in range(8)); botao(m, 'Limpar cena').click(); expect(m.locator('.cena img')).to_have_count(0)
            ok('cena: todos veem, só o mestre importa, move e limpa')
            m.locator('summary', has_text='Monstros').click()
            m.get_by_placeholder('Nome do novo monstro').fill('Marinheiro'); botao(m, 'Cadastrar monstro').click(); m.wait_for_timeout(800); sql('update public.monstros set vida_max=200, vida_atual=200')
            m.get_by_label('Marinheiro (quantidade)').fill('1') if m.get_by_label('Marinheiro (quantidade)').count() else campo(m, 'Marinheiro (quantidade)').fill('1')
            m.get_by_placeholder('Nome do combate').fill('Cais'); botao(m, 'Iniciar combate').click()
            botao(m, 'Rolar iniciativa (D10)').click(); expect(m.get_by_role('heading', name=re.compile('Rodada 1 · vez de'))).to_be_visible()
            if m.get_by_role('heading', name='Rodada 1 · vez de Marinheiro').count():
                botao(m, 'Encerrar turno').click()
            expect(j.get_by_role('heading', name=re.compile('vez de Novo personagem'))).to_be_visible()
            j.get_by_label('Ação', exact=True).select_option('habilidade'); j.get_by_label('Habilidade', exact=True).select_option(label='Punho de Fogo (3 Vigor)')
            botao(j, 'Agir').click(); expect(j.locator('.resultado').filter(has_text='Punho de Fogo')).to_be_visible()
            expect(j.get_by_text('Ação usada. Só um bônus próprio ainda pode ser ativado.')).to_be_visible(); ok('jogadora usa habilidade no seu turno; Vigor gasto')
            j.screenshot(path='/tmp/d10-combate.png', full_page=True)
            assert j.evaluate('document.documentElement.scrollWidth') <= 375
            botao(j, 'Encerrar turno').click(); expect(m.get_by_role('heading', name=re.compile('vez de Marinheiro'))).to_be_visible()
            m.get_by_label('Ação', exact=True).select_option('atacar'); botao(m, 'Agir').click(); expect(m.locator('.resultado').filter(has_text='ataca')).to_be_visible()
            ok('monstro ataca pelo mestre')
            aba(j, 'Personagem'); aba(j, 'Habilidades'); j.screenshot(path='/tmp/d10-ficha-celular.png', full_page=True)
            assert j.evaluate('document.documentElement.scrollWidth') <= 375; ok('sem rolagem horizontal no celular')
            aba(m, 'Personagem'); aba(m, 'Habilidades'); m.screenshot(path='/tmp/d10-ficha-mestre.png', full_page=True)
    finally:
        if erros: print('Avisos do navegador:', erros, flush=True)
        gw.terminate()
    if erros:
        print('ERROS NO NAVEGADOR:\n' + '\n'.join(erros)); sys.exit(1)
    print(f'\n{passos} verificações aprovadas, nenhum erro inesperado no navegador.')

main()

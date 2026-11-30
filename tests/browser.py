"""Exercise Valdória through its production build with isolated storage."""
import os
from math import hypot
from pathlib import Path
import socket
import subprocess
import time
import urllib.request
from contextlib import contextmanager
from datetime import datetime, timezone
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
MONGO = os.getenv("VALDORIA_TEST_MONGO")


@contextmanager
def server(uri="disabled"):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    database = "reino_valdoria_test_" + uuid4().hex[:10]
    env = {**os.environ, "PORT": str(port), "HOST": "127.0.0.1",
           "MONGODB_URI": uri, "MONGODB_DATABASE": database}
    address = f"http://127.0.0.1:{port}"
    node = subprocess.check_output(["node", "-p", "process.execPath"], cwd=ROOT, text=True).strip()
    process = subprocess.Popen([node, "server/index.js"], cwd=ROOT, env=env)
    try:
        for _ in range(70):
            try:
                with urllib.request.urlopen(address + "/api/health", timeout=1) as response:
                    if response.status == 200:
                        break
            except OSError:
                if process.poll() is not None:
                    raise RuntimeError("Execute npm run build antes dos testes de navegador.")
                time.sleep(0.15)
        else:
            raise RuntimeError("Servidor de teste indisponível.")
        yield address
    finally:
        process.terminate()
        process.wait(timeout=12)
        if uri != "disabled":
            subprocess.run(["node", "--input-type=module", "-e", """
                import { MongoClient } from 'mongodb';
                const client = new MongoClient(process.env.MONGODB_URI);
                try { await client.db(process.env.MONGODB_DATABASE).dropDatabase(); }
                finally { await client.close(); }
            """], cwd=ROOT, env=env, check=True)


def open_page(browser, address, width=1060, height=720, mobile=False):
    context = browser.new_context(viewport={"width": width, "height": height},
                                  reduced_motion="reduce", is_mobile=mobile,
                                  has_touch=mobile, ignore_https_errors=False)
    page = context.new_page()
    page.clock.set_fixed_time(time.time() * 1000)
    page.set_default_timeout(18000)
    issues = []

    def collect_console(message):
        # The offline atlas reports an expected 503, and SwiftShader may emit
        # internal driver messages while Chromium captures a thumbnail.
        if message.type == "error" and "status of 503" not in message.text:
            issues.append(message.text)

    page.on("console", collect_console)
    page.on("pageerror", lambda error: issues.append(str(error)))
    page.on("response", lambda response: issues.append(f"{response.status} {response.url}")
            if response.status in (401, 404, 500) else None)
    page.goto(address, wait_until="networkidle", timeout=45000)
    page.locator("#app[data-ready=true]").wait_for(timeout=45000)
    expect(page.locator(".world-canvas")).to_have_count(1)
    return context, page, issues


def action(page, name, scope=""):
    return page.locator(f"{scope} [data-action='{name}']").first


def assert_catalogue_centered(page):
    catalogue = page.get_by_role("dialog", name="Catálogo do Reino")
    expect(catalogue).to_be_visible()
    box = catalogue.bounding_box()
    assert abs(box["x"] + box["width"] / 2 - page.viewport_size["width"] / 2) <= 1
    assert abs(box["y"] + box["height"] / 2 - page.viewport_size["height"] / 2) <= 1
    categories = catalogue.get_by_role("navigation", name="Categorias do catálogo").bounding_box()
    section = catalogue.locator(".catalogue-section").bounding_box()
    if page.viewport_size["width"] > 620:
        assert abs(categories["x"] + categories["width"] - section["x"]) <= 1
        assert abs(categories["y"] - section["y"]) <= 1
    else:
        assert abs(categories["y"] + categories["height"] - section["y"]) <= 1
    expect(catalogue.locator(".category-header").get_by_role("navigation")).to_be_visible()


def assert_radial_selection(page, name, count=5):
    selection = page.get_by_role("group", name=f"Ações para {name}", exact=True)
    expect(selection).to_be_visible()
    buttons = selection.get_by_role("button")
    expect(buttons).to_have_count(count)
    ring, *targets = selection.evaluate(
        "menu => [menu, ...menu.querySelectorAll('button')].map(node => node.getBoundingClientRect().toJSON())"
    )
    assert abs(ring["width"] - ring["height"]) <= 1
    x, y = ring["x"] + ring["width"] / 2, ring["y"] + ring["height"] / 2
    card = selection.locator(".selection-card")
    expect(card.get_by_role("heading", name=name, exact=True)).to_be_visible()
    expect(card).to_contain_text("Nível 1")
    panel = card.bounding_box()
    assert hypot(panel["x"] + panel["width"] / 2 - x, panel["y"] + panel["height"] / 2 - y) <= 1
    for box in targets:
        assert box["x"] >= 0 and box["x"] + box["width"] <= page.viewport_size["width"]
        assert box["y"] >= 0 and box["y"] + box["height"] <= page.viewport_size["height"]
        radius = hypot(box["x"] + box["width"] / 2 - x, box["y"] + box["height"] / 2 - y)
        assert abs(radius - ring["width"] / 2) <= 1
    return x, y


READ_SAVED = """
        slot => new Promise((resolve, reject) => {
          const open = indexedDB.open('reino-valdoria-saves', 1);
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const req = open.result.transaction('kingdoms').objectStore('kingdoms').get(slot);
            req.onsuccess = () => { open.result.close(); resolve(req.result?.state ?? null); };
            req.onerror = () => reject(req.error);
          };
        })
    """


def stored(page, slot):
    return page.evaluate(READ_SAVED, slot)


def assert_no_errors(issues):
    assert not issues, "\n".join(issues)


def offline(browser, address):
    context, page, issues = open_page(browser, address)
    page.clock.set_fixed_time(datetime.now(timezone.utc))
    expect(page.locator("#gold")).to_have_text("1,5k")
    expect(page.locator("#gold")).to_have_attribute("title", "1.500")
    expect(page.locator("#people")).to_have_text("12")
    action(page, "missions", ".dock").click()
    expect(page.locator("#mission-active-title")).to_have_text("A sede do reino")
    action(page, "mission-claim", "#panel").click()
    expect(page.locator(".mission-account strong")).to_have_text("Nível 2")
    expect(page.locator("#mission-active-title")).to_have_text("Portas abertas")
    action(page, "close", "#panel").click()
    starter = stored(page, "own")
    assert starter["territory"] == {"lots": []}
    assert [o["type"] for o in starter["objects"]] == ["stockade", "villageWall", "cityGate"]
    action(page, "territory", ".dock").click()
    expect(page.locator("#panel")).to_contain_text("12 × 12 m")
    picker = page.locator("#expansion-lot")
    expect(picker).to_have_value("0,2")
    available = page.locator("#panel").bounding_box()["y"]
    scale = max(72 / (1060 - 24), 72 / (available - 24))
    page.mouse.click(530 - 6 / scale, available / 2 + 30 / scale)
    expect(picker).to_have_value("-1,2")
    picker.select_option("0,2")
    expect(action(page, "expand", "#panel")).to_contain_text("806 ouro")
    expect(page.locator(".territory-price")).to_contain_text("6 trechos de nível 1 × 31 ouro")
    action(page, "expand", "#panel").click()
    expect(page.locator("#gold")).to_have_text("694")
    expect(page.locator("#panel")).to_be_visible()
    expect(picker).to_have_value("")
    expect(action(page, "expand", "#panel")).to_be_disabled()
    expect(picker.locator('option[value="0,2"]')).to_have_count(0)
    available = page.locator("#panel").bounding_box()["y"]
    scale = max(72 / (1060 - 24), 84 / (available - 24))
    page.mouse.click(530 + 6 / scale, available / 2 + 36 / scale)
    expect(picker).to_have_value("0,3")
    expect(action(page, "expand", "#panel")).to_contain_text("916 ouro")
    expect(action(page, "expand", "#panel")).to_be_disabled()
    expect(page.locator(".territory-balance")).to_contain_text("Saldo insuficiente")
    page.keyboard.press("Escape")
    expect(page.locator("#panel")).not_to_be_visible()
    page.wait_for_function(f"""async () => {{
        const realm=await ({READ_SAVED})('own');
        return realm?.territory.lots.includes('0,2')&&realm.objects.some(object=>object.id==='per-4'&&object.z===36);
    }}""")
    page.reload(wait_until="networkidle")
    page.locator("#app[data-ready=true]").wait_for(timeout=45000)
    assert stored(page, "own")["territory"]["lots"] == ["0,2"]

    # Exercise saved realms that predate the parcel layout through their normal entry points.
    legacy = {**starter, "gold": 100000, "territory": dict.fromkeys(("north", "east", "south", "west"), 0),
              "objects": [starter["objects"][0]]}
    page.evaluate("""state => new Promise((resolve, reject) => {
        const open=indexedDB.open('reino-valdoria-saves',1);
        open.onsuccess=()=>{
            const db=open.result,tx=db.transaction('kingdoms','readwrite');
            tx.objectStore('kingdoms').put({state,revision:0},'own');
            tx.oncomplete=()=>{db.close();resolve();};
            tx.onerror=()=>reject(tx.error);
        };
        open.onerror=()=>reject(open.error);
    })""", legacy)
    page.reload(wait_until="networkidle")
    page.locator("#app[data-ready=true]").wait_for(timeout=45000)
    expect(page.locator("#gold")).to_have_text("100k")
    saved = stored(page, "own")
    assert not any(obj["type"] in ("villageWall", "cityGate") for obj in saved["objects"])
    expect(action(page, "fortifications", ".camera-tools")).not_to_be_visible()
    expect(page.locator("#game > header")).to_have_count(0)
    expect(page.get_by_text("Vale de Valdória", exact=True)).not_to_be_visible()
    expect(page.get_by_text("Seu reino", exact=True)).not_to_be_visible()
    expect(page.locator("#catalogue")).not_to_be_visible()
    page.get_by_role("button", name="Enquadrar castelo").click()
    expect(page.locator("#selection h3")).to_have_text("Castelo Nível 1")
    expect(page.locator("#selection .selection-residents")).to_contain_text("12 moradores")
    expect(action(page, "gate", "#selection")).to_have_text("Fechar portão")
    action(page, "gate", "#selection").click()
    expect(action(page, "gate", "#selection")).to_have_text("Abrir portão")
    action(page, "undo", ".dock").click()
    expect(action(page, "gate", "#selection")).to_have_text("Fechar portão")
    action(page, "catalogue", ".dock").click()
    page.locator('[data-category="walls"]').click()
    page.locator('[data-item="villageWall"]').click()
    expect(page.get_by_role("dialog", name="Construir muralha da vila")).to_be_visible()
    expect(action(page, "buy-village-wall", "#panel")).to_contain_text("10.385")
    action(page, "buy-village-wall", "#panel").click()
    expect(page.locator("#selection h3")).to_have_text("Muralha da vila")
    expect(page.locator("#placement")).not_to_be_visible()
    action(page, "catalogue", ".dock").click()
    expect(page.locator('[data-item="villageWall"]')).to_be_disabled()
    action(page, "catalogue", "#catalogue").click()
    action(page, "territory", ".dock").click()
    page.locator('#panel [data-action="preview-expansion"][data-value="east"]').click()
    action(page, "expand", "#panel").click()
    page.wait_for_function(f"""async () => (await ({READ_SAVED})('own'))
        ?.objects.some(object => object.id === 'per-5' && object.x === 212)""")
    action(page, "fortifications", ".camera-tools").click()
    page.locator('#panel [data-value="village-wall"]').click()
    expect(page.locator("#selection h3")).to_have_text("Muralha da vila")
    expect(action(page, "move", "#selection")).to_have_count(0)
    expect(action(page, "upgrade-walls", "#selection")).to_contain_text("12.708")
    action(page, "upgrade-walls", "#selection").click()
    expect(page.locator("#selection small")).to_have_text("Nível 2")
    expect(action(page, "upgrade-walls", "#selection")).to_contain_text("Nível 3")
    action(page, "fortifications", ".camera-tools").click()
    expect(page.locator('#panel [data-value="per-4"]')).to_contain_text("Nível 1")
    page.locator('#panel [data-value="per-4"]').click()
    expect(page.locator("#selection h3")).to_have_text("Portão sul")
    action(page, "upgrade-gate", "#selection").click()
    expect(page.locator("#selection small")).to_have_text("Nível 2")
    expect(action(page, "gate", "#selection")).to_have_text("Fechar portão")
    page.wait_for_function(f"""async () => (await ({READ_SAVED})('own'))
        ?.objects.some(object => object.id === 'per-4' && object.wallLevel === 2)""")
    page.reload(wait_until="networkidle")
    page.locator("#app[data-ready=true]").wait_for(timeout=45000)
    action(page, "fortifications", ".camera-tools").click()
    expect(page.locator('#panel [data-value="village-wall"]')).to_contain_text("Nível 2")
    expect(page.locator('#panel [data-value="per-4"]')).to_contain_text("Nível 2")
    expect(page.locator('#panel [data-value="per-5"]')).to_contain_text("Nível 1")
    expect(page.locator('#panel [data-value="per-6"]')).to_contain_text("Nível 1")
    action(page, "close", "#panel").click()
    saved = stored(page, "own")
    assert [obj["wallLevel"] for obj in saved["objects"] if obj["type"] == "cityGate"] == [2, 1, 1]
    action(page, "settings", ".game-tools").click()
    expect(page.get_by_label("Nome do reino")).to_have_value("Vale de Valdória")
    action(page, "saves", "#panel").click()
    page.locator('#panel [data-value="empty"]').click()
    expect(page.locator("#panel")).not_to_be_visible()
    expect(page.locator("#people")).to_have_text("0")

    catalogue_button = action(page, "catalogue", ".dock")
    catalogue_button.click()
    assert_catalogue_centered(page)
    catalogue = page.locator("#catalogue")
    expect(catalogue.get_by_role("button", name="Limpar área")).to_have_count(0)
    catalogue.get_by_role("button", name="Campo e criação").click()
    catalogue.get_by_role("button", name="Estábulos", exact=True).click()
    expect(catalogue.locator('[data-item="stable"]')).to_be_visible()
    expect(catalogue.locator('[data-item="farm"]')).to_have_count(0)
    catalogue.get_by_role("button", name="Comércio e ofícios").click()
    expect(catalogue.locator('[data-item="barrel"]')).to_have_count(0)
    catalogue.get_by_role("button", name="Decorações").click()
    catalogue.get_by_role("button", name="Objetos e acessórios").click()
    expect(catalogue.locator('[data-item="barrel"]')).to_be_visible()
    expect(catalogue.locator('[data-item="brazier"]')).to_have_count(0)
    catalogue.get_by_role("button", name="Iluminação").click()
    expect(catalogue.locator('[data-item="brazier"]')).to_be_visible()
    page.keyboard.press("Escape")
    expect(catalogue_button).to_have_attribute("aria-expanded", "false")
    catalogue_button.click()
    page.locator('[data-category="housing"]').click()
    hut = page.locator('[data-item="hut"]')
    expect(hut).to_contain_text("3 moradores")
    hut.click()
    expect(page.locator("#catalogue")).not_to_be_visible()
    expect(page.locator("#placement")).to_be_visible()
    expect(action(page, "confirm", "#placement")).to_have_count(0)
    expect(action(page, "repeat", "#placement")).to_have_attribute("aria-pressed", "true")
    action(page, "rotate", "#placement").click()
    page.mouse.move(530, 360)
    page.mouse.down()
    page.mouse.move(580, 360, steps=3)
    page.mouse.move(530, 360, steps=3)
    page.mouse.up()
    expect(page.locator("#gold")).to_have_text("5k")
    action(page, "overview", ".camera-tools").click()
    page.mouse.click(530, 360)
    expect(page.locator("#gold")).to_have_text("4,89k")
    expect(page.locator("#people")).to_have_text("3")
    page.mouse.click(530, 360)
    expect(page.locator("#toast")).to_have_text("A área está ocupada.")
    expect(page.locator("#gold")).to_have_text("4,89k")
    page.mouse.click(650, 360)
    expect(page.locator("#gold")).to_have_text("4,78k")
    expect(page.locator("#people")).to_have_text("6")
    expect(page.locator("#catalogue")).not_to_be_visible()
    expect(page.locator("#placement")).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.locator("#placement")).not_to_be_visible()
    action(page, "undo", ".dock").click()
    expect(page.locator("#gold")).to_have_text("4,89k")
    page.wait_for_function("""
      async () => {
        const db = await new Promise(resolve => {
          const r = indexedDB.open('reino-valdoria-saves',1);
          r.onsuccess = () => resolve(r.result);
        });
        return new Promise(resolve => {
          const r = db.transaction('kingdoms').objectStore('kingdoms').get('empty');
          r.onsuccess = () => { db.close(); resolve(r.result?.state?.objects.length===1); };
        });
      }
    """)
    assert stored(page, "empty")["objects"][0]["rotation"] == 1

    page.mouse.click(530, 360)
    x, y = assert_radial_selection(page, "Casebre de palha")
    expect(page.locator(".selection-card")).to_contain_text("3 moradores")
    expect(page.locator(".selection-card")).to_contain_text("+9 ouro por ciclo")
    assert hypot(x-530, y-360) < 55
    action(page, "show-building-upgrade", "#selection").click()
    expect(page.locator(".upgrade-effects")).to_contain_text("3 → 4")
    action(page, "upgrade-building", "#panel").click()
    expect(page.locator("#people")).to_have_text("4")
    expect(page.locator(".selection-card")).to_contain_text("Nível 2")
    action(page, "undo", ".dock").click()
    expect(page.locator("#people")).to_have_text("3")
    page.mouse.move(795, 270)
    page.mouse.down(button="right")
    page.mouse.move(870, 310, steps=4)
    page.mouse.up(button="right")
    page.wait_for_function(
        "x => Math.abs(parseFloat(document.querySelector('#selection').style.left) - x) > 5", arg=x
    )
    action(page, "overview", ".camera-tools").click()
    action(page, "move", "#selection").click()
    expect(page.locator("#placement")).to_be_visible()
    expect(action(page, "confirm", "#placement")).to_have_count(0)
    page.mouse.click(650, 360)
    expect(page.locator("#toast")).to_have_text("Construção movida.")
    expect(page.locator("#placement")).not_to_be_visible()
    expect(page.locator("#gold")).to_have_text("4,89k")
    page.mouse.click(530, 360)
    expect(page.locator("#selection")).not_to_be_visible()
    page.mouse.click(650, 360)
    expect(page.get_by_role("group", name="Ações para Casebre de palha")).to_be_visible()
    action(page, "undo", ".dock").click()
    expect(page.locator("#toast")).to_have_text("Última alteração desfeita.")
    page.wait_for_function("""() => {
      const box = document.querySelector('#selection').getBoundingClientRect();
      return Math.hypot(box.x + box.width/2 - 530, box.y + box.height/2 - 360) < 55;
    }""")
    action(page, "delete", "#selection").click()
    expect(page.locator("#selection")).not_to_be_visible()
    expect(page.locator("#people")).to_have_text("0")
    action(page, "undo", ".dock").click()
    expect(page.locator("#people")).to_have_text("3")

    action(page, "undo", ".dock").click()
    expect(page.locator("#gold")).to_have_text("5k")

    catalogue_button.click()
    page.locator('[data-category="walls"]').click()
    expect(page.locator('[data-item="wall"],[data-item="lowWall"],[data-item="cityGate"]')).to_have_count(0)
    page.locator('[data-item="palisade"]').click()
    action(page, "line", "#placement").click()
    page.mouse.click(530, 360)
    expect(page.locator("#gold")).to_have_text("5k")
    page.locator(".world-canvas").focus()
    for _ in range(16):
        page.keyboard.press("ArrowRight")
    page.keyboard.press("Enter")
    expect(page.locator("#gold")).to_have_text("4,91k")
    action(page, "undo", ".dock").click()
    expect(page.locator("#gold")).to_have_text("5k")

    action(page, "territory", ".dock").click()
    expect(page.locator("#panel")).to_contain_text("faixa de terreno plano de 36 m")
    east = page.locator('#panel [data-action="preview-expansion"][data-value="east"]')
    east.click()
    expect(east).to_have_attribute("aria-pressed", "true")
    expect(action(page, "expand", "#panel")).to_have_text("Comprar ao leste")
    page.keyboard.press("Escape")
    expect(page.locator("#gold")).to_have_text("5k")
    assert stored(page, "empty")["territory"]["east"] == 0
    action(page, "territory", ".dock").click()
    action(page, "expand", "#panel").click()
    expect(page.locator("#gold")).to_have_text("4,33k")
    expect(page.locator("#toast")).to_contain_text("Faixa de 36 m liberada")
    action(page, "settings", ".game-tools").click()
    action(page, "save", "#panel").click()
    expect(page.get_by_text("Salvamento atualizado.")).to_be_visible()
    page.reload(wait_until="networkidle")
    page.locator("#app[data-ready=true]").wait_for(timeout=45000)
    action(page, "settings", ".game-tools").click()
    action(page, "saves", "#panel").click()
    page.locator('#panel [data-value="empty"]').click()
    expect(page.locator("#gold")).to_have_text("4,33k")
    assert stored(page, "empty")["territory"]["north"] == 1
    action(page, "walk", ".dock").click()
    expect(page.locator("#crosshair")).to_be_visible()
    action(page, "map", ".dock").click()
    expect(page.get_by_text("O servidor está indisponível.", exact=False)).to_be_visible()
    expect(page.locator(".map-pin.npc")).to_have_count(5)
    assert_no_errors(issues)
    context.close()
    print("OK navegador sem MongoDB: construção, movimentação, linha, rotação, desfazer, expansão, IndexedDB e câmera.")


def register_kingdom(page, alias, username, realm):
    action(page, "settings", ".game-tools").click()
    page.get_by_label("Nome do reino").fill(realm)
    page.get_by_role("button", name="Aplicar").click()
    action(page, "account", ".game-tools").click()
    page.wait_for_url("**/login.html")
    page.get_by_role("button", name="Criar conta", exact=True).click()
    page.get_by_label("Nome do jogador").fill(alias)
    page.get_by_label("Usuário").fill(username)
    page.get_by_label("Senha", exact=True).fill("senha-para-" + username)
    page.get_by_role("button", name="Criar minha conta").click()
    page.locator("#app[data-ready=true]").wait_for(timeout=45000)
    action(page, "map", ".dock").click()
    page.wait_for_url("**/mapa.html")
    expect(page.locator(".map-pin.mine")).to_have_count(1)
    expect(page.get_by_role("link", name=f"Visitar {realm}")).to_be_visible()
    assert not page.evaluate("performance.getEntriesByType('resource').some(e => /three-.*\\.js/.test(e.name))")


def multiplayer(browser, address):
    first, aria, errors_a = open_page(browser, address, 930, 660)
    register_kingdom(aria, "Aria do Vale", "aria", "Castelo de Aria")
    second, ulric, errors_b = open_page(browser, address, 930, 660)
    register_kingdom(ulric, "Ulric da Serra", "ulric", "Castelo de Ulric")
    expect(ulric.locator(".map-pin.npc")).to_have_count(5)
    ulric.get_by_role("button", name="Jogadores").click()
    expect(ulric.locator(".map-pin")).to_have_count(2)
    ulric.get_by_role("button", name="Ocultar meu reino").click()
    expect(ulric.locator(".map-pin.mine")).to_have_count(0)
    ulric.get_by_role("button", name="Mostrar meu reino").click()
    expect(ulric.locator(".map-pin.mine")).to_have_count(1)
    ulric.locator("#atlas-search").fill("Aria")
    expect(ulric.locator(".map-pin")).to_have_count(1)
    ulric.locator(".map-pin").click()
    expect(ulric.locator(".realm-card.active")).to_contain_text("Castelo de Aria")
    ulric.get_by_role("link", name="Visitar Castelo de Aria").click()
    expect(ulric.locator("#visit strong")).to_have_text("Castelo de Aria", timeout=30000)
    expect(action(ulric, "catalogue", ".dock")).to_be_disabled()
    aria.get_by_role("link", name="Visitar Castelo de Aria").click()
    expect(aria.locator("#visit strong")).to_have_text("Castelo de Aria", timeout=30000)
    expect(aria.locator("#visit")).to_contain_text("1 visitante", timeout=30000)
    expect(ulric.locator("#visit")).to_contain_text("1 visitante", timeout=30000)
    action(ulric, "leave", "#visit").click()
    expect(ulric.locator("#visit")).not_to_be_visible()
    expect(action(ulric, "catalogue", ".dock")).to_be_enabled()
    action(ulric, "map", ".dock").click()
    ulric.get_by_role("button", name="NPCs").click()
    ulric.get_by_role("link", name="Visitar Bastião do Grifo").click()
    expect(ulric.locator("#visit")).to_contain_text("NPC", timeout=30000)
    expect(ulric.locator("#visit strong")).to_have_text("Bastião do Grifo")
    ulric.get_by_role("button", name="Enquadrar castelo").click()
    expect(ulric.locator("#selection .selection-residents")).to_contain_text("30 moradores")
    expect(ulric.locator("#selection button")).to_have_count(1)
    action(ulric, "account", ".game-tools").click()
    ulric.get_by_role("button", name="Sair da conta").click()
    expect(ulric.get_by_text("Você saiu da conta.")).to_be_visible()
    assert ulric.context.cookies() == []
    ulric.get_by_label("Usuário").fill("ulric")
    ulric.get_by_label("Senha", exact=True).fill("senha-para-ulric")
    ulric.get_by_role("button", name="Entrar", exact=True).last.click()
    ulric.locator("#app[data-ready=true]").wait_for(timeout=45000)
    action(ulric, "settings", ".game-tools").click()
    expect(ulric.get_by_label("Nome do reino")).to_have_value("Castelo de Ulric")
    assert_no_errors(errors_a)
    assert_no_errors(errors_b)
    first.close()
    second.close()
    print("OK multiplayer: cadastro, login, mapa automático, visibilidade, miniaturas, NPCs e presença simultânea.")


def mobile_layout(browser, address):
    context, page, issues = open_page(browser, address, 390, 844, mobile=True)
    page.clock.set_fixed_time(datetime.now(timezone.utc))
    action(page, "settings", ".game-tools").tap()
    action(page, "saves", "#panel").tap()
    page.locator('#panel [data-value="empty"]').tap()
    expect(page.locator("#panel")).not_to_be_visible()
    expect(page.locator("#catalogue")).not_to_be_visible()
    action(page, "catalogue", ".dock").tap()
    assert_catalogue_centered(page)
    page.locator('[data-item="hut"]').tap()
    expect(page.locator("#placement")).to_be_visible()
    expect(page.locator("#catalogue")).not_to_be_visible()
    page.touchscreen.tap(195, 422)
    expect(page.locator("#gold")).to_have_text("4,89k")
    page.touchscreen.tap(275, 422)
    expect(page.locator("#gold")).to_have_text("4,78k")
    expect(page.locator("#placement")).to_be_visible()
    action(page, "cancel", "#placement").tap()
    expect(page.locator("#placement")).not_to_be_visible()
    action(page, "undo", ".dock").tap()
    expect(page.locator("#gold")).to_have_text("4,89k")
    page.touchscreen.tap(195, 422)
    x, y = assert_radial_selection(page, "Casebre de palha")
    assert hypot(x-195, y-422) < 55
    action(page, "move", "#selection").tap()
    page.touchscreen.tap(275, 422)
    expect(page.locator("#toast")).to_have_text("Construção movida.")
    expect(page.locator("#placement")).not_to_be_visible()
    action(page, "walk", ".dock").tap()
    expect(page.locator("#touch-walk")).to_be_visible()
    action(page, "territory", ".dock").tap()
    page.locator('#panel [data-action="preview-expansion"][data-value="west"]').tap()
    expect(action(page, "expand", "#panel")).to_have_text("Comprar ao oeste")
    action(page, "close", "#panel").tap()
    expect(page.locator("#touch-walk")).to_be_visible()
    assert page.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches")
    action(page, "map", ".dock").tap()
    expect(page.get_by_role("heading", name="Mapa-múndi")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert_no_errors(issues)
    context.close()
    print("OK celular: catálogo centralizado, construção e movimentação por toque, mapa e movimento reduzido.")


def main():
    with sync_playwright() as playwright:
        options = {"headless": True, "args": ["--enable-unsafe-swiftshader"]}
        channel = os.getenv("VALDORIA_BROWSER_CHANNEL")
        if channel:
            options["channel"] = channel
        with playwright.chromium.launch(**options) as browser:
            with server() as address:
                offline(browser, address)
                mobile_layout(browser, address)
            if MONGO:
                with server(MONGO) as address:
                    multiplayer(browser, address)
            else:
                print("Multiplayer ignorado: defina VALDORIA_TEST_MONGO para rodar este cenário.")


if __name__ == "__main__":
    main()


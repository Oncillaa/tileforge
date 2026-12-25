"""Real local Chromium acceptance. Python Playwright, Pillow and Node 20+ are optional QA tools."""
import io
import json
import os
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import urlparse
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
checks = []
def verify(value, label):
    assert value, label
    checks.append(label)

def run():
    env = {**os.environ, "PORT":"0", "BASE_PATH":"/apps/tileforge/"}
    with tempfile.TemporaryDirectory() as temp, subprocess.Popen(["node","server.mjs"],cwd=ROOT,env=env,stdout=subprocess.PIPE,text=True) as server:
        try:
            url = server.stdout.readline().strip().split()[-1]
            tmp = Path(temp)
            with sync_playwright() as pw:
                opts={"headless":True,"args":["--disable-dev-shm-usage"]}
                if os.getenv("TILEFORGE_CHROMIUM"): opts["executable_path"]=os.environ["TILEFORGE_CHROMIUM"]
                browser=pw.chromium.launch(**opts)
                requests=set();errors=[];http_errors=[];prompts=[];answers=[]
                def watch(page):
                    page.on("pageerror",lambda e: errors.append(str(e)))
                    page.on("console",lambda msg:errors.append(msg.text) if msg.type=="error" else None)
                    page.on("request",lambda req:requests.add(req.url))
                    page.on("response",lambda res:http_errors.append((res.status,res.url)) if res.status>=400 else None)
                    def respond(dialog):
                        prompts.append((dialog.type,dialog.message))
                        answer=answers.pop(0) if dialog.type=="confirm" and answers else True
                        if answer: dialog.accept()
                        else: dialog.dismiss()
                    page.on("dialog",respond)
                def choose(page, tile):
                    page.locator('[data-tile="%d"]'%tile).click()
                def tool(page, name):
                    page.locator('[data-tool="%s"]'%name).click()
                def at(page,x,y):
                    box=page.locator("#board").bounding_box()
                    size=page.evaluate("({w:document.getElementById('board').width/16,h:document.getElementById('board').height/16})")
                    return box["x"]+(x+.5)*box["width"]/size["w"],box["y"]+(y+.5)*box["height"]/size["h"]
                def click_cell(page,x,y):
                    page.locator("#board").scroll_into_view_if_needed()
                    point=at(page,x,y);page.mouse.click(*point)
                def drag_cell(page,start,end):
                    page.locator("#board").scroll_into_view_if_needed()
                    page.mouse.move(*at(page,*start));page.mouse.down();page.mouse.move(*at(page,*end),steps=1);page.mouse.up()
                def export_file(page,kind,label):
                    page.locator("#export").click()
                    with page.expect_download() as info:
                        page.get_by_role("button",name=label,exact=True).click()
                    out=tmp/("download."+kind);info.value.save_as(out)
                    return out.read_bytes(),info.value.suggested_filename
                def export_json(page,ru=False):
                    data,name=export_file(page,"json","Скачать JSON" if ru else "Download JSON")
                    return json.loads(data),name
                def export_png(page,ru=False):
                    data,_=export_file(page,"png","Скачать PNG" if ru else "Download PNG")
                    return Image.open(io.BytesIO(data)).convert("RGBA")
                def open_bytes(page,data,name="map.json"):
                    page.locator("#file").set_input_files({"name":name,"mimeType":"application/json","buffer":data})
                    page.wait_for_timeout(120)
                def read_cell(m,layer,x,y):
                    return m["layers"][layer]["cells"][y*m["width"]+x]
                def new_map(page,width,height,terrain=0,name="Field"):
                    page.locator("#new").click()
                    page.locator("#project-name").fill(name)
                    page.locator("#width").fill(str(width));page.locator("#height").fill(str(height));page.locator("#terrain-start").select_option(str(terrain))
                    page.get_by_role("button",name="Create map",exact=True).click()
                ctx=browser.new_context(viewport={"width":1440,"height":940},locale="en-US",accept_downloads=True)
                p=ctx.new_page();watch(p);p.goto(url+"?lang=en",wait_until="networkidle")
                verify(p.locator("#map-name").inner_text()=="Breakwater","desktop loads original example")
                verify(p.locator("[data-tile]").count()==20 and p.locator(".layer-row").count()==2,"twenty tiles and two layer controls")
                verify(p.evaluate("document.documentElement.scrollWidth===innerWidth"),"no desktop horizontal overflow")
                if os.getenv("TILEFORGE_SCREENSHOTS"):
                    p.screenshot(path=str(ROOT/"docs/desktop.png"),full_page=True)
                    demo_png=export_png(p);demo_png.save(ROOT/"examples/breakwater.png")

                p.locator("#new").click();p.locator("#width").fill("3");p.get_by_role("button",name="Create map",exact=True).click()
                verify(p.locator(".form-error").inner_text()!="" and p.locator("#dialog").evaluate("(d)=>d.open"),"invalid dimensions keep modal open")
                p.locator("#width").fill("8");p.locator("#height").fill("6");p.locator("#project-name").fill("QA Harbor");p.locator("#terrain-start").select_option("0");p.get_by_role("button",name="Create map",exact=True).click()
                verify(p.locator("#dimensions").inner_text()=="8 × 6","created blank map from actual dialog")
                m,_=export_json(p);verify(all(cell==0 for layer in m["layers"] for cell in layer["cells"]),"both starting layers transparent")
                choose(p,3);drag_cell(p,(3,0),(3,5))
                m,_=export_json(p)
                verify(all(read_cell(m,0,3,y)==3 for y in range(6)) and sum(c!=0 for c in m["layers"][0]["cells"])==6,"one mouse drag paints full interpolated barrier")
                p.locator("#undo").click();m,_=export_json(p);verify(not any(m["layers"][0]["cells"]),"entire stroke is one undo")
                p.locator("#redo").click();m,_=export_json(p);verify(sum(c==3 for c in m["layers"][0]["cells"])==6,"redo restores full stroke")
                choose(p,1);tool(p,"fill");click_cell(p,0,0);m,_=export_json(p)
                verify(sum(c==1 for c in m["layers"][0]["cells"])==18 and all(read_cell(m,0,x,2)==0 for x in range(4,8)),"fill respects barrier")
                verify(not any(m["layers"][1]["cells"]),"fill remains active-layer only")
                p.locator("#select-layer-1").click();choose(p,12);tool(p,"brush");click_cell(p,1,1)
                m,_=export_json(p);verify(read_cell(m,1,1,1)==12 and read_cell(m,0,1,1)==1,"detail brush preserves underlying terrain")
                tool(p,"erase");click_cell(p,1,1);m,_=export_json(p);verify(read_cell(m,1,1,1)==0 and read_cell(m,0,1,1)==1,"eraser clears only active detail")
                p.locator("#undo").click();m,_=export_json(p);verify(read_cell(m,1,1,1)==12,"undo restores erased detail")
                p.locator("#select-layer-0").click();tool(p,"pick");click_cell(p,3,2);verify(p.locator("#tile-name").inner_text()=="Earth","sample reads active layer")
                p.locator("#board").focus();p.keyboard.press("b");p.keyboard.press("ArrowRight");p.keyboard.press("Space")
                m,_=export_json(p);verify(read_cell(m,0,4,2)==3,"keyboard cursor and Space paint selected tool")
                p.locator("#board").focus();p.keyboard.press("Control+z");m,_=export_json(p);verify(read_cell(m,0,4,2)==0,"Ctrl-Z undo")
                p.locator("#board").focus();p.keyboard.press("Control+Shift+z");m,_=export_json(p);verify(read_cell(m,0,4,2)==3,"Ctrl-Shift-Z redo")
                p.locator("#toggle-layer-1").click();p.locator("#select-layer-1").click();choose(p,13);click_cell(p,2,2)
                m,_=export_json(p);verify(m["layers"][1]["visible"] is False and read_cell(m,1,2,2)==0,"hidden layer refuses painting")
                verify("Hidden layer" in p.locator("#active-display").inner_text(),"hidden state clearly indicated")

                with p.expect_download() as d:
                    p.locator("#atlas").click()
                atlas_path=tmp/"atlas.png";d.value.save_as(atlas_path);atlas=Image.open(atlas_path).convert("RGBA")
                verify(atlas.size==(80,64),"atlas exports exact 5 × 4 original tiles")
                if os.getenv("TILEFORGE_SCREENSHOTS"):atlas.save(ROOT/"docs/field-atlas.png")
                verify(atlas.crop((0,0,16,16)).getchannel("A").getextrema()==(0,0),"tile zero is fully transparent")
                def tile(id):x=(id%5)*16;y=(id//5)*16;return atlas.crop((x,y,x+16,y+16))
                png=export_png(p);verify(png.size==(128,96),"PNG dimensions are native 16px per tile")
                verify(png.crop((16,16,32,32)).tobytes()==tile(1).tobytes(),"hidden detail leaves original terrain pixels")
                p.locator("#grid").click();nogrid=export_png(p)
                verify(png.tobytes()==nogrid.tobytes(),"grid and cursor never leak into PNG")
                p.locator("#toggle-layer-1").click();composed=export_png(p)
                ref=Image.alpha_composite(tile(1),tile(12));crop=composed.crop((16,16,32,32))
                maximum=max(abs(a-b) for a,b in zip(ref.tobytes(),crop.tobytes()))
                verify(maximum<=1,"visible terrain/detail composition matches atlas pixels")
                p.locator("#toggle-layer-0").click();top_only=export_png(p)
                verify(top_only.crop((16,16,32,32)).tobytes()==tile(12).tobytes(),"only visible details exported with transparency")
                p.locator("#toggle-layer-1").click();empty=export_png(p)
                verify(empty.getchannel("A").getextrema()==(0,0),"both hidden layers export transparent canvas")
                p.locator("#toggle-layer-0").click();p.locator("#toggle-layer-1").click()

                p.locator("#resize").click();p.locator("#width").fill("4");p.locator("#height").fill("4");answers.append(False);p.get_by_role("button",name="Resize",exact=True).click()
                verify(p.locator("#dimensions").inner_text()=="8 × 6" and p.locator("#dialog").evaluate("(d)=>d.open"),"declined crop preserves map")
                answers.append(True);p.get_by_role("button",name="Resize",exact=True).click();m,_=export_json(p)
                verify((m["width"],m["height"])==(4,4) and read_cell(m,1,1,1)==12 and read_cell(m,0,3,3)==3,"crop preserves overlap only")
                p.locator("#undo").click();m,_=export_json(p)
                verify((m["width"],m["height"])==(8,6) and read_cell(m,0,3,5)==3,"undo restores cropped dimensions and cells")
                p.locator("#resize").click();p.locator("#width").fill("10");p.locator("#height").fill("9");p.get_by_role("button",name="Resize",exact=True).click();m,_=export_json(p)
                verify((m["width"],m["height"])==(10,9) and read_cell(m,0,9,8)==0,"expansion fills transparent cells")
                p.locator("#rename").click();p.locator("#project-name").fill("<img src=x onerror=alert(1)>");p.get_by_role("button",name="Save name",exact=True).click()
                verify(p.locator("#map-name").inner_text()=="<img src=x onerror=alert(1)>" and p.locator("#map-name img").count()==0,"hostile-looking name remains inert text")
                saved,filename=export_json(p);verify(filename.startswith("tileforge-") and filename.endswith(".json") and "<" not in filename,"local export uses safe filename")
                open_bytes(p,b'{"format":"tileforge","version":1,"bad":true}')
                verify(p.locator(".toast").inner_text().startswith("Invalid map"),"malformed import displays error")
                now,_=export_json(p);verify(now==saved,"failed import preserves current project")
                open_bytes(p,b' '* (256*1024+1))
                verify(p.locator(".toast").inner_text().startswith("Invalid map"),"file size limit checked before reading")
                hostile=dict(saved);hostile["name"]="Полевой <svg onload=alert(1)> 🐈"
                open_bytes(p,json.dumps(hostile,ensure_ascii=False).encode("utf-8"))
                verify(p.locator("#map-name").inner_text()==hostile["name"] and p.locator("#map-name svg").count()==0,"valid hostile-looking import text inert")
                roundtrip,_=export_json(p);verify(roundtrip==hostile,"JSON import/export round-trip exact")
                p.locator("#rename").click();p.locator("#project-name").fill("Unsaved work");p.get_by_role("button",name="Save name",exact=True).click()
                answers.append(False);open_bytes(p,json.dumps(saved).encode())
                verify(p.locator("#map-name").inner_text()=="Unsaved work","declining valid import preserves unsaved document")
                answers.append(True);open_bytes(p,json.dumps(saved).encode())
                verify(p.locator("#map-name").inner_text()==saved["name"],"confirmed import replaces after validation")
                verify(p.locator("#undo").is_disabled(),"loading another file clears undo history")
                p.locator("#language").click();verify(p.locator("html").get_attribute("lang")=="ru" and p.locator("#export").inner_text()=="Экспорт","locale toggle translated primary UI")
                p.locator("#language").click();p.locator("#demo").click()
                for _ in range(4):
                    if p.locator("#zoom-in").is_enabled():p.locator("#zoom-in").click()
                verify(p.evaluate("document.querySelector('#viewport').scrollWidth>document.querySelector('#viewport').clientWidth"),"zoom increases pannable area")
                view=p.locator("#viewport").bounding_box();tool(p,"navigate")
                left=p.locator("#viewport").evaluate("v=>v.scrollLeft")
                x,y=view["x"]+view["width"]/2,view["y"]+view["height"]/2
                p.mouse.move(x,y);p.mouse.down();p.mouse.move(x-60,y,steps=4);p.mouse.up()
                verify(p.locator("#viewport").evaluate("v=>v.scrollLeft")>left,"mouse Navigate pans real scroll viewport")
                dmap,_=export_json(p);verify(dmap==json.loads((ROOT/"examples/breakwater.tileforge.json").read_text()),"navigation does not paint or mutate demo")
                p.locator("#fit").click();verify(p.locator("#viewport").evaluate("v=>v.scrollWidth<=v.clientWidth+1"),"Fit shows full board horizontally")
                ctx.close()

                mobile=browser.new_context(viewport={"width":390,"height":844},locale="ru-RU",is_mobile=True,has_touch=True,accept_downloads=True)
                q=mobile.new_page();watch(q);q.goto(url+"?lang=ru",wait_until="networkidle")
                verify(q.locator("#map-name").inner_text()=="Волнорез" and q.evaluate("document.documentElement.scrollWidth===innerWidth"),"Russian mobile 390px no horizontal overflow")
                if os.getenv("TILEFORGE_SCREENSHOTS"):q.screenshot(path=str(ROOT/"docs/mobile.png"),full_page=True)
                q.locator("#palette-jump").click();verify(q.evaluate("document.activeElement?.dataset.tile")=="1","mobile palette jump focuses active tile")
                choose(q,4);q.locator("#map-jump").click();verify(q.evaluate("document.activeElement.id")=="board","mobile return focuses editing board")
                x,y=at(q,0,0);q.touchscreen.tap(x,y)
                mq,_=export_json(q,ru=True);verify(read_cell(mq,0,0,0)==4,"actual touchscreen tap paints")
                q.locator("#undo").click();mq,_=export_json(q,ru=True);verify(read_cell(mq,0,0,0)==6,"touch paint undo")
                # A canceled native touch gesture restores the pre-stroke snapshot.
                q.locator("#map-jump").click();x,y=at(q,0,0);x2,y2=at(q,4,0)
                cdp=mobile.new_cdp_session(q)
                cdp.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":[{"x":x,"y":y,"id":1}]})
                cdp.send("Input.dispatchTouchEvent",{"type":"touchMove","touchPoints":[{"x":x2,"y":y2,"id":1}]})
                cdp.send("Input.dispatchTouchEvent",{"type":"touchCancel","touchPoints":[]})
                q.wait_for_timeout(60)
                mq,_=export_json(q,ru=True);verify(all(read_cell(mq,0,i,0)==6 for i in range(5)),"native touch cancellation rolls back stroke")
                mobile.close()

                for language in ["ru","en"]:
                    tiny=browser.new_context(viewport={"width":320,"height":720},locale=language,is_mobile=True,has_touch=True)
                    r=tiny.new_page();watch(r);r.goto(url+"?lang="+language,wait_until="networkidle")
                    verify(r.evaluate("document.documentElement.scrollWidth===innerWidth"),"320px viewport fits "+language)
                    verify(r.locator("#palette-jump").is_visible() and r.locator("#map-jump").is_visible(),"mobile navigation controls available "+language)
                    tiny.close()

                portable=ROOT/"dist/tileforge.html"
                off=browser.new_context(viewport={"width":1100,"height":800},locale="en-US",offline=True,accept_downloads=True)
                z=off.new_page();watch(z);z.goto(portable.as_uri(),wait_until="load")
                verify(z.locator("#map-name").inner_text()=="Breakwater","standalone HTML works without network")
                choose(z,4);click_cell(z,0,0);zz,_=export_json(z)
                verify(read_cell(zz,0,0,0)==4,"portable editor paints and downloads JSON")
                portable_png=export_png(z);verify(portable_png.size==(384,288),"portable exports native PNG")
                zz["name"]="Offline round-trip";open_bytes(z,json.dumps(zz).encode())
                verify(z.locator("#map-name").inner_text()=="Offline round-trip","portable imports editable JSON offline")
                off.close();browser.close()
                verify(not errors,"no uncaught page or CSP errors: "+str(errors))
                verify(not http_errors,"no failed local HTTP responses: "+str(http_errors))
                base=urlparse(url)
                verify(all(urlparse(req).scheme not in ("http","https") or urlparse(req).netloc==base.netloc for req in requests),"no external HTTP(S) requests")
                print("PASS",len(checks),"real Chromium checks")
                for check in checks:print("  •",check)
        finally:
            server.terminate()
            server.wait(timeout=10)

if __name__=="__main__":run()

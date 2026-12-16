# Garmin Dashboard – Windows szinkronizáló + Vercel weboldal

## Mit tud ez a verzió?

- A Garmin-adatlekérdezés **a saját Windows gépeden** fut, nem Vercel szerverről.
- A Garmin hivatalos Personal API Python kliensét használja a hitelesítéshez és az adatokhoz.
- Lekéri az egészségügyi összesítéseket az utolsó `HEALTH_DAYS` napra (alapérték: 30), a napi pulzus- és SpO₂-adatokat napokra bontva, valamint a futási/tevékenység-előzményt az `ACTIVITY_START_DATE` dátumtól lapozva.
- A lekérdezésekből egyetlen `garmin_data.xml` készül, majd a Vercel Blob **privát** tárhelyére kerül.
- Csak akkor tölti fel és cseréli le a Blob XML-t, ha a Garmin-lekérdezések és az XML-építés sikeresek. Hiba esetén a korábbi felhős XML érintetlen marad.
- A weboldal továbbra is Vercelen fut, egyetlen jelszavas belépéssel.

**Felszerelés/cipő adatok:** a frissített Windowsos szinkronizáló a Garmin Connect felszereléslistáját, majd felszerelésenként a hozzá kapcsolt tevékenységeket is lekérdezi. A futásokhoz rendelt cipő neve bekerül az XML-be, a cipőtáblázat első/utolsó használati dátuma és futott kilométere pedig a letöltött tevékenységekből számolódik. A Garmin nem minden fióknál vagy minden felszerelésnél ad vissza azonos mezőket; ha a felszerelés-végpont nem érhető el, a többi adatkör szinkronizálása ettől még folytatódik.

## 1. Garmin Personal API kulcs

1. Jelentkezz be a Garmin Connect weboldalra.
2. Nyisd meg a Personal API Key oldalt: https://connect.garmin.com/personal-api
3. Hozz létre kulcsot, és mentsd el biztonságos helyre. A Garmin csak egyszer mutatja meg.
4. A kulcsot NE küldd el chatben, és ne töltsd fel GitHubra.

A hivatalos Garmin Python kliens dokumentációja: https://github.com/garmin/connect-personal-api-python

## 2. Vercel Blob privát tárhely

1. A Vercel projektben nyisd meg a **Storage** részt.
2. Hozz létre egy **Private** hozzáférésű Blob store-t.
3. A Blob store beállításainál másold ki a `BLOB_READ_WRITE_TOKEN` értéket.
4. Ezt a tokent csak a Windows gépeden használt `.env.local` fájlba tedd. Ne tedd GitHubra.

A privát Blob tárhely dokumentációja: https://vercel.com/docs/vercel-blob/private-storage

## 3. Windows beállítás

1. Csomagold ki a projektet egy állandó mappába, például `C:\GarminDashboard`.
2. Telepíts Python 3.12 vagy újabb verziót.
3. Másold le az `.env.example` fájlt `.env.local` néven.
4. Nyisd meg a `.env.local` fájlt, és a `BLOB_READ_WRITE_TOKEN` helyére illeszd be a Vercel Blob tokent.
5. A Garmin-kulcsot mentsd külön fájlba, például:
   `%USERPROFILE%\.config\garmin\connect-personal-api-key`
   A fájl tartalma kizárólag maga a kulcs legyen. Hozd létre a mappát, ha még nem létezik.
6. Ha más helyre mentetted a kulcsfájlt, állítsd át a `GARMIN_API_KEY_FILE` értékét az `.env.local` fájlban. Windows alatt használhatsz teljes elérési utat.
7. Dupla kattintással indítsd el a `sync_windows.bat` fájlt.

Az első futtatás létrehozza a Python virtuális környezetet, telepíti a függőségeket, majd elindítja a lekérdezést. A folyamat a terminálban részletesen jelzi a készülő adatköröket. A helyi `garmin_data.xml` fájl is elkészül.

## 4. Időszakok módosítása

Az `.env.local` fájlban:

- `HEALTH_DAYS=30` – egészségügyi adatok lekérdezése ennyi napra visszamenőleg.
- `ACTIVITY_START_DATE=2000-01-01` – tevékenységek kezdődátuma, így alaphelyzetben a teljes elérhető futási előzményt lekéri.

A napi pulzus- és SpO₂-végpontok dátumonként kérhetők, ezért a `HEALTH_DAYS` növelése több API-hívást jelent.

## 5. Automatikus napi frissítés Windows Feladatütemezővel

1. Nyisd meg a Windows **Feladatütemező** alkalmazást.
2. Válaszd az **Alapfeladat létrehozása** lehetőséget.
3. Név: `Garmin Dashboard szinkronizálás`.
4. Indítás: naponta, az általad választott időpontban.
5. Művelet: **Program indítása**.
6. Program/script: a projekt `sync_windows.bat` fájljának teljes elérési útja.
7. Fejezd be a varázslót. A gépnek az ütemezett időpontban bekapcsolva és internetkapcsolattal kell lennie.

Kézi frissítéshez bármikor futtasd újra a `sync_windows.bat` fájlt.

## 6. Vercel weboldal

A meglévő privát GitHub repositoryba töltsd fel a projekt fájljait, majd a Vercelben importáld a repositoryt. A Vercel projekt Environment Variables beállításai közé add meg:

- `DASHBOARD_PASSWORD` – a weboldal egyetlen belépési jelszava.
- `AUTH_SECRET` – legalább 32 véletlenszerű karakter.

A Blob store legyen ehhez a Vercel projekthez kapcsolva, hogy a webes API a `BLOB_READ_WRITE_TOKEN`-nel hozzáférjen a privát XML-hez. A Garmin API-kulcsot és a Windows `.env.local` fájlt nem kell, és nem szabad a Vercelre feltölteni.

## 7. Biztonság és hibakezelés

- A weboldal a Blob XML-t csak belépés után szolgálja ki.
- A böngésző nem kap közvetlen, nyilvános Blob URL-t.
- A Garmin API-kulcs csak a Windows gépen marad.
- Ha bármelyik kötelező Garmin API-hívás hibával leáll, a szinkron nem tölti fel az új XML-t; a korábbi felhős állomány megmarad.
- A helyi XML személyes adatokat tartalmaz. Ne tedd nyilvános mappába vagy GitHubra.

## 8. Felszerelés- és futócipő-adatok

A frissített `sync_garmin.py` a Garmin Connect olvasási végpontjait használja a felszerelések és a hozzájuk rendelt tevékenységek lekérdezéséhez. A felszerelés-hozzárendeléseket felszerelésenként kéri le, nem minden egyes futáshoz külön, így kevesebb API-hívás szükséges. A tevékenységrekordok `gearName` mezővel egészülnek ki, a `gear` adatkör pedig a futócipők táblázatához tartalmazza a használati összesítéseket.

A felszerelés-lekérdezés opcionális: ha a Garmin valamelyik felszerelés-végpontja hibát ad, a napló figyelmeztetést ír ki, de az egészségügyi és tevékenységadatok szinkronizálása tovább folytatódik. Az első futtatás naplójában keresd a `Garmin felszerelések` és `Felszerelés-hozzárendelések` sorokat.

"""
Journal des arrêts des lignes SBC (Kosme, Sidel, Elopak, Combi, A3 Speed)
Petit serveur local : base de données SQLite + page web.

Lancement : double-cliquer sur « Lancer le journal.bat »
            (ou, dans un terminal :  python app.py)
La page s'ouvre toute seule dans le navigateur.
Python 3.8 ou plus récent, sans rien installer d'autre.
"""
import json
import os
import sqlite3
import sys
import threading
import webbrowser
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, unquote

ICI = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(ICI, "donnees", "arrets.db")
STATIC = os.path.join(ICI, "static")
SEED = os.path.join(ICI, "donnees", "donnees_initiales.json")
PORT = int(os.environ.get("JOURNAL_PORT", "8765"))
# Mettre JOURNAL_RESEAU=1 pour ouvrir le journal aux autres appareils du même Wi-Fi
HOTE = "0.0.0.0" if os.environ.get("JOURNAL_RESEAU") == "1" else "127.0.0.1"

COLS = ["id", "ligne", "code", "desc", "section", "typeG", "typeS", "machine",
        "debut", "reception", "fin", "symptome", "cause", "action",
        "technicien", "approx", "maj", "categorie", "poste", "mode",
        "typeArret", "nature"]
# Codes d'arrêt créés par l'utilisateur (onglet « Codes ») ; ligne vide = toutes les lignes
CODE_COLS = ["id", "code", "desc", "ligne", "machine", "typeG", "typeS", "maj"]

VERROU = threading.Lock()


def connexion():
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    return con


def initialiser():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    neuve = not os.path.exists(DB_PATH) or os.path.getsize(DB_PATH) == 0
    con = connexion()
    rcfa_neuve = con.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='rcfa'").fetchone() is None
    con.execute("""
        CREATE TABLE IF NOT EXISTS arrets (
            id TEXT PRIMARY KEY,
            ligne TEXT NOT NULL,
            code TEXT, "desc" TEXT, section TEXT, typeG TEXT, typeS TEXT, machine TEXT,
            debut TEXT NOT NULL, reception TEXT, fin TEXT,
            symptome TEXT, cause TEXT, action TEXT, technicien TEXT,
            approx INTEGER DEFAULT 0, maj TEXT, categorie TEXT
        )""")
    con.execute("CREATE INDEX IF NOT EXISTS idx_debut ON arrets(debut)")
    # Colonnes de la fiche de saisie, ajoutées aux bases existantes sans toucher aux arrêts déjà notés
    presentes = {r["name"] for r in con.execute("PRAGMA table_info(arrets)")}
    for col in ("poste", "mode", "typeArret", "nature"):
        if col not in presentes:
            con.execute('ALTER TABLE arrets ADD COLUMN "%s" TEXT' % col)
    con.execute("""
        CREATE TABLE IF NOT EXISTS analyses (
            cle TEXT PRIMARY KEY,
            contenu TEXT NOT NULL,
            maj TEXT
        )""")
    # Analyses de pannes (RCFA) : la fiche entière est gardée en JSON dans « contenu »
    con.execute("""
        CREATE TABLE IF NOT EXISTS rcfa (
            id TEXT PRIMARY KEY,
            ligne TEXT NOT NULL,
            code TEXT,
            contenu TEXT NOT NULL,
            maj TEXT
        )""")
    con.execute("""
        CREATE TABLE IF NOT EXISTS codes (
            id TEXT PRIMARY KEY,
            code TEXT NOT NULL,
            "desc" TEXT, ligne TEXT, machine TEXT, typeG TEXT, typeS TEXT, maj TEXT
        )""")
    if (neuve or rcfa_neuve) and os.path.exists(SEED):
        with open(SEED, encoding="utf-8") as f:
            seed = json.load(f)
        if neuve:
            for it in seed.get("arrets", []):
                ecrire_arret(con, it)
            for cle, a in seed.get("analyses", {}).items():
                con.execute("INSERT OR REPLACE INTO analyses VALUES (?,?,?)",
                            (cle, a["contenu"], a.get("maj")))
        # La table RCFA arrive après coup : on y met les fiches de départ une seule fois
        for r in seed.get("rcfa", []):
            ecrire_rcfa(con, r)
    con.commit()
    con.close()


def ecrire_arret(con, it):
    vals = []
    for c in COLS:
        v = it.get(c)
        if c == "approx":
            v = 1 if v else 0
        elif v is None:
            v = None if c in ("fin", "reception") else ""
        else:
            v = str(v)
        vals.append(v)
    cols = ",".join('"%s"' % c for c in COLS)
    con.execute("INSERT OR REPLACE INTO arrets (%s) VALUES (%s)" % (cols, ",".join("?" * len(COLS))), vals)


def ecrire_rcfa(con, r):
    con.execute("INSERT OR REPLACE INTO rcfa VALUES (?,?,?,?,?)",
                (r["id"], r["ligne"], r.get("code", ""), json.dumps(r, ensure_ascii=False), r.get("maj")))


def ecrire_code(con, c):
    vals = ["" if c.get(k) is None else str(c.get(k)).strip() for k in CODE_COLS]
    cols = ",".join('"%s"' % k for k in CODE_COLS)
    con.execute("INSERT OR REPLACE INTO codes (%s) VALUES (%s)" % (cols, ",".join("?" * len(CODE_COLS))), vals)


def ligne_vers_dict(r):
    d = {c: r[c] for c in COLS}
    d["approx"] = bool(d["approx"])
    for c in ("fin", "reception"):
        if not d[c]:
            d[c] = None
    return d


class Gestionnaire(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=STATIC, **k)

    def log_message(self, fmt, *args):  # journal console discret
        premier = str(args[0]) if args else ""
        if "/api/" in premier or "favicon" in premier:
            return
        sys.stderr.write("%s\n" % (fmt % args))

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, data, code=200):
        corps = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(corps)))
        self.end_headers()
        self.wfile.write(corps)

    def _corps(self):
        n = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(n).decode("utf-8") or "{}")

    def do_GET(self):
        chemin = urlparse(self.path).path
        if chemin == "/api/arrets":
            try:
                con = connexion()
                rows = con.execute("SELECT * FROM arrets ORDER BY debut").fetchall()
                ana = con.execute("SELECT * FROM analyses").fetchall()
                rc = con.execute("SELECT contenu FROM rcfa ORDER BY maj").fetchall()
                cd = con.execute("SELECT * FROM codes").fetchall()
                con.close()
            except Exception as e:
                return self._json({"erreur": str(e)}, 500)
            return self._json({
                "arrets": [ligne_vers_dict(r) for r in rows],
                "analyses": {a["cle"]: {"contenu": a["contenu"], "maj": a["maj"]} for a in ana},
                "rcfa": [json.loads(r["contenu"]) for r in rc],
                "codes": [{k: c[k] for k in CODE_COLS} for c in cd],
            })
        return super().do_GET()

    def do_POST(self):
        chemin = urlparse(self.path).path
        try:
            if chemin == "/api/arrets":
                # Un arrêt, ou une liste d'arrêts enregistrés d'un seul coup (import, code modifié)
                corps = self._corps()
                lot = corps if isinstance(corps, list) else [corps]
                if any(not it.get("id") or not it.get("ligne") or not it.get("debut") for it in lot):
                    return self._json({"erreur": "Arrêt incomplet"}, 400)
                with VERROU:
                    con = connexion()
                    for it in lot:
                        ecrire_arret(con, it)
                    con.commit()
                    con.close()
                return self._json({"ok": True})
            if chemin == "/api/codes":
                c = self._corps()
                if not c.get("id") or not str(c.get("code") or "").strip():
                    return self._json({"erreur": "Code incomplet"}, 400)
                with VERROU:
                    con = connexion()
                    ecrire_code(con, c)
                    con.commit()
                    con.close()
                return self._json({"ok": True})
            if chemin == "/api/analyses":
                a = self._corps()
                if not a.get("cle") or a.get("contenu") is None:
                    return self._json({"erreur": "Analyse incomplète"}, 400)
                with VERROU:
                    con = connexion()
                    con.execute("INSERT OR REPLACE INTO analyses VALUES (?,?,?)",
                                (a["cle"], a["contenu"], datetime.now().isoformat(timespec="seconds")))
                    con.commit()
                    con.close()
                return self._json({"ok": True})
            if chemin == "/api/rcfa":
                r = self._corps()
                if not r.get("id") or not r.get("ligne"):
                    return self._json({"erreur": "RCFA incomplète"}, 400)
                with VERROU:
                    con = connexion()
                    ecrire_rcfa(con, r)
                    con.commit()
                    con.close()
                return self._json({"ok": True})
        except Exception as e:  # message lisible pour la page
            return self._json({"erreur": str(e)}, 500)
        self._json({"erreur": "Inconnu"}, 404)

    def do_DELETE(self):
        chemin = urlparse(self.path).path
        tables = {"/api/arrets/": "arrets", "/api/rcfa/": "rcfa", "/api/codes/": "codes"}
        for prefixe, table in tables.items():
            if chemin.startswith(prefixe):
                ident = unquote(chemin[len(prefixe):])
                try:
                    with VERROU:
                        con = connexion()
                        con.execute("DELETE FROM %s WHERE id=?" % table, (ident,))
                        con.commit()
                        con.close()
                except Exception as e:
                    return self._json({"erreur": str(e)}, 500)
                return self._json({"ok": True})
        self._json({"erreur": "Inconnu"}, 404)


def main():
    initialiser()
    try:
        serveur = ThreadingHTTPServer((HOTE, PORT), Gestionnaire)
    except OSError:
        # Le journal tourne déjà : on ouvre simplement la page
        webbrowser.open("http://localhost:%d" % PORT)
        return
    url = "http://localhost:%d" % PORT
    print("Journal des arrêts lancé : %s" % url)
    print("Base de données : %s" % DB_PATH)
    print("Laissez cette fenêtre ouverte pendant l'utilisation. Fermez-la pour arrêter le journal.")
    threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        serveur.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()

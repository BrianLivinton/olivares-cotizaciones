#!/usr/bin/env python3
"""
OG Olivares Group — Actualizador automático de cotizaciones para GitHub Actions (Schema 3.2).

Principio estricto de veracidad:
- PROHIBIDO inventar, simular o estimar precios, variaciones, retornos o volatilidad.
- Oro Internacional: consulta la Gold Data API oficial de XAUS (`xaus.com`, gratuita, sin key):
  - `/api/v1/spot?compact=1`
  - `/api/v1/intraday?symbol=xau&hours=24`
  - `/api/v1/history`
  Calcula Cambio 24h, Retorno YTD, Retorno 1 año y Volatilidad 30d (desvío muestral anualizado
  de retornos logarítmicos × √252 × 100) exclusivamente a partir de lecturas reales.
- Olivares Group: extrae `24k`, `18k`, `14k` (Compra y Venta) desde `olivares_page_url`
  (`https://www.olivaresgroup.com/`) respetando estrictamente la asociación de cada celda/tarjeta
  y validando la monotonicidad física `24K > 18K > 14K` y `Venta >= Compra`. Si falla o el HTML
  cambia, conserva intactos los últimos valores válidos.
- Banco Ciudad · Oro: actualiza Oro · Compra por gramo (`24K`, `18K`, `14K`) y
  Lingotes · Venta (`1g`, `10g`, `50g`), conservando los últimos valores válidos ante
  cualquier bloqueo o cambio HTML.
- Dólar Blue: consulta `https://dolarapi.com/v1/dolares/blue`.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import math
import os
import re
import sys
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

try:
    from zoneinfo import ZoneInfo

    BA_TZ = ZoneInfo("America/Argentina/Buenos_Aires")
except Exception:
    BA_TZ = timezone(timedelta(hours=-3))

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_CONFIG_PATH = ROOT_DIR / "public" / "config.json"
DEFAULT_OUTPUT_PATH = ROOT_DIR / "public" / "cotizaciones.json"

KARAT_KEYS = ("24K", "18K", "14K")
INGOT_KEYS = ("1g", "10g", "50g")
OLIVARES_METAL_KEYS = ("oro24k", "oro18k", "oro14k")

USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


def now_ba() -> datetime:
    return datetime.now(BA_TZ)


def now_ba_iso() -> str:
    return now_ba().isoformat(timespec="seconds")


def format_ba_hm(iso_str: str | None) -> str:
    if not iso_str or not isinstance(iso_str, str):
        return now_ba().strftime("%H:%M")
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        return dt.astimezone(BA_TZ).strftime("%H:%M")
    except Exception:
        return now_ba().strftime("%H:%M")


def parse_iso_dt(iso_str: str | None) -> datetime | None:
    if not iso_str or not isinstance(iso_str, str):
        return None
    try:
        return datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
    except Exception:
        return None


def load_json_file(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    with path.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
        return data if isinstance(data, dict) else {}


def atomic_write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_suffix(".json.tmp")
    with tmp_path.open("w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    os.replace(tmp_path, path)


def parse_number(raw: Any, allow_zero: bool = False, allow_negative: bool = False) -> float | None:
    if isinstance(raw, (int, float)) and not isinstance(raw, bool):
        val = float(raw)
        if not math.isfinite(val):
            return None
        if not allow_negative and val < 0:
            return None
        if not allow_zero and val == 0:
            return None
        return val
    if not isinstance(raw, str):
        return None
    cleaned = (
        raw.strip()
        .replace("$", "")
        .replace("USD", "")
        .replace("ARS", "")
        .replace("%", "")
        .replace("\xa0", "")
        .strip()
    )
    if not cleaned:
        return None
    if "," in cleaned and "." in cleaned:
        if cleaned.rfind(",") > cleaned.rfind("."):
            cleaned = cleaned.replace(".", "").replace(",", ".")
        else:
            cleaned = cleaned.replace(",", "")
    elif "," in cleaned:
        parts = cleaned.split(",")
        if len(parts) == 2 and len(parts[1]) <= 2:
            cleaned = cleaned.replace(",", ".")
        else:
            cleaned = cleaned.replace(",", "")
    elif "." in cleaned:
        parts = cleaned.split(".")
        # Handle Argentine thousands separator like 151.000 or 1.975.836
        if len(parts) > 2 or (len(parts) == 2 and len(parts[1]) == 3):
            cleaned = cleaned.replace(".", "")
    cleaned = re.sub(r"[^0-9.\-]", "", cleaned)
    try:
        val = float(cleaned)
        if not math.isfinite(val):
            return None
        if not allow_negative and val < 0:
            return None
        if not allow_zero and val == 0:
            return None
        return val
    except ValueError:
        return None


def http_get_text(
    url: str,
    timeout: int = 15,
    headers: dict[str, str] | None = None,
) -> str:
    req_headers = {
        "User-Agent": USER_AGENT,
        "Accept": "application/json, text/csv, text/html;q=0.9, */*;q=0.8",
        "Accept-Language": "es-AR,es;q=0.9,en;q=0.8",
        "Cache-Control": "no-cache",
    }
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, headers=req_headers, method="GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw_bytes = resp.read()
        encoding = resp.headers.get_content_charset() or "utf-8"
        return raw_bytes.decode(encoding, errors="replace")


def http_get_json(
    url: str,
    timeout: int = 15,
    headers: dict[str, str] | None = None,
) -> Any:
    return json.loads(http_get_text(url, timeout=timeout, headers=headers))


def strip_html(html: str) -> str:
    no_scripts = re.sub(
        r"<(script|style)[^>]*>.*?</\1>", " ", html, flags=re.IGNORECASE | re.DOTALL
    )
    text = re.sub(r"<[^>]+>", " ", no_scripts)
    return re.sub(r"\s+", " ", text).strip()


# ---------------------------------------------------------------------------
# 1. Dólar Blue (dolarapi.com)
# ---------------------------------------------------------------------------
def update_dolar_blue(
    data: dict[str, Any],
    cfg: dict[str, Any],
    timeout: int,
    checked_at: str,
) -> bool:
    blue_cfg = cfg.get("automation", {}).get("dolarBlue", {})
    status_entry = data["sourcesStatus"]["dolarBlue"]
    status_entry["lastCheckedAt"] = checked_at

    if not blue_cfg.get("enabled", True):
        status_entry["detail"] = "Fuente Dólar Blue deshabilitada en config.json."
        return False

    api_url = (
        os.environ.get("DOLAR_BLUE_API_URL")
        or blue_cfg.get("apiUrl")
        or "https://dolarapi.com/v1/dolares/blue"
    )

    try:
        payload = http_get_json(api_url, timeout=timeout)
        if not isinstance(payload, dict):
            raise ValueError("Respuesta inesperada de dolarapi.com.")
        compra = parse_number(payload.get("compra"))
        venta = parse_number(payload.get("venta"))
        if compra is None or venta is None:
            raise ValueError("Campos compra/venta ausentes o inválidos.")

        api_ts = payload.get("fechaActualizacion")
        data["dolarBlue"]["compra"] = round(compra, 2)
        data["dolarBlue"]["venta"] = round(venta, 2)
        data["dolarBlue"]["updatedAt"] = api_ts if isinstance(api_ts, str) and api_ts else checked_at
        data["dolarBlue"]["status"] = "ok"

        status_entry["ok"] = True
        status_entry["state"] = "ok"
        status_entry["lastSuccessAt"] = checked_at
        status_entry["detail"] = (
            f"Actualizado desde dolarapi.com (Compra {compra:.0f} / Venta {venta:.0f})."
        )
        return True
    except Exception as exc:
        status_entry["ok"] = False
        status_entry["state"] = "preserved_on_error"
        status_entry["detail"] = f"Error al consultar Dólar Blue ({exc}). Último valor válido conservado."
        return False


# ---------------------------------------------------------------------------
# 2. Oro Internacional (XAUS Gold Data API: spot + intraday + history)
# ---------------------------------------------------------------------------
def compute_xaus_metrics(
    spot_usd: float,
    spot_iso: str,
    intraday_payload: Any,
    history_payload: Any,
) -> dict[str, float | None]:
    spot_dt = parse_iso_dt(spot_iso) or datetime.now(timezone.utc)
    spot_epoch = int(spot_dt.timestamp())

    # Extract daily closes from /history
    daily_points: list[tuple[str, float]] = []
    if isinstance(history_payload, dict) and isinstance(history_payload.get("points"), list):
        for item in history_payload["points"]:
            if not isinstance(item, dict):
                continue
            d = item.get("d") or item.get("date")
            c = parse_number(item.get("c") if "c" in item else item.get("close"))
            if isinstance(d, str) and c is not None:
                daily_points.append((d, c))
        daily_points.sort(key=lambda pair: pair[0])

    # A) Cambio 24h: prefer /intraday reading closest to 24h ago (within [18h, 30h])
    change_24h_abs: float | None = None
    change_24h_pct: float | None = None

    if isinstance(intraday_payload, dict) and isinstance(intraday_payload.get("points"), list):
        target_sec = spot_epoch - 86400
        best_pt: tuple[int, float] | None = None
        best_diff: int | None = None
        for item in intraday_payload["points"]:
            if not isinstance(item, dict):
                continue
            raw_t = parse_number(item.get("t") if "t" in item else item.get("timestamp"), allow_zero=True)
            p = parse_number(item.get("p") if "p" in item else item.get("price"))
            if raw_t is None or p is None:
                continue
            t_sec = int(raw_t // 1000) if raw_t > 1e12 else int(raw_t)
            age_sec = spot_epoch - t_sec
            if age_sec < 18 * 3600 or age_sec > 30 * 3600:
                continue
            diff = abs(t_sec - target_sec)
            if best_diff is None or diff < best_diff:
                best_diff = diff
                best_pt = (t_sec, p)
        if best_pt is not None and best_pt[1] > 0:
            ref_p = best_pt[1]
            change_24h_abs = round(spot_usd - ref_p, 2)
            change_24h_pct = round(((spot_usd - ref_p) / ref_p) * 100.0, 2)

    # Fallback 24h to previous real daily close if intraday was unavailable
    if change_24h_pct is None and len(daily_points) >= 2:
        spot_date_str = spot_dt.astimezone(timezone.utc).strftime("%Y-%m-%d")
        prev_close = None
        for d, c in reversed(daily_points):
            if d < spot_date_str:
                prev_close = c
                break
        if prev_close is None:
            prev_close = daily_points[-2][1]
        if prev_close and prev_close > 0:
            change_24h_abs = round(spot_usd - prev_close, 2)
            change_24h_pct = round(((spot_usd - prev_close) / prev_close) * 100.0, 2)

    # B) Retorno YTD: use precomputed return_ytd_pct or compute from last close of prev year
    ytd_return_pct: float | None = None
    if isinstance(history_payload, dict):
        pre_ytd = parse_number(
            history_payload.get("return_ytd_pct"), allow_zero=True, allow_negative=True
        )
        if pre_ytd is not None:
            ytd_return_pct = round(pre_ytd, 1)
    if ytd_return_pct is None and daily_points:
        curr_year = spot_dt.astimezone(timezone.utc).year
        prev_prefix = f"{curr_year - 1}-"
        curr_prefix = f"{curr_year}-"
        ref_close = None
        for d, c in reversed(daily_points):
            if d.startswith(prev_prefix):
                ref_close = c
                break
        if ref_close is None:
            for d, c in daily_points:
                if d.startswith(curr_prefix):
                    ref_close = c
                    break
        if ref_close and ref_close > 0:
            ytd_return_pct = round(((spot_usd - ref_close) / ref_close) * 100.0, 1)

    # C) Retorno 1 año: use precomputed return_1y_pct or compute from close ~365d ago
    one_year_return_pct: float | None = None
    if isinstance(history_payload, dict):
        pre_1y = parse_number(
            history_payload.get("return_1y_pct"), allow_zero=True, allow_negative=True
        )
        if pre_1y is not None:
            one_year_return_pct = round(pre_1y, 1)
    if one_year_return_pct is None and daily_points:
        target_dt = spot_dt.astimezone(timezone.utc) - timedelta(days=365)
        best_c = None
        best_days = None
        for d, c in daily_points:
            try:
                pt_dt = datetime.strptime(d, "%Y-%m-%d").replace(tzinfo=timezone.utc)
            except ValueError:
                continue
            delta_days = abs((pt_dt - target_dt).total_seconds()) / 86400.0
            if delta_days <= 15.0 and (best_days is None or delta_days < best_days):
                best_days = delta_days
                best_c = c
        if best_c and best_c > 0:
            one_year_return_pct = round(((spot_usd - best_c) / best_c) * 100.0, 1)

    # D) Volatilidad 30d: annualized sample std dev of last 30 daily log returns (× √252 × 100)
    volatility_30d_pct: float | None = None
    if len(daily_points) >= 31:
        closes = [c for _, c in daily_points[-31:]]
        if all(c > 0 for c in closes):
            log_returns = [math.log(closes[i] / closes[i - 1]) for i in range(1, len(closes))]
            n = len(log_returns)
            if n >= 2:
                mean = sum(log_returns) / n
                sample_var = sum((r - mean) ** 2 for r in log_returns) / (n - 1)
                vol = math.sqrt(sample_var) * math.sqrt(252.0) * 100.0
                if math.isfinite(vol):
                    volatility_30d_pct = round(vol, 1)

    return {
        "change_24h_abs": change_24h_abs,
        "change_24h_pct": change_24h_pct,
        "ytd_return_pct": ytd_return_pct,
        "one_year_return_pct": one_year_return_pct,
        "volatility_30d_pct": volatility_30d_pct,
    }


def update_gold_international(
    data: dict[str, Any],
    cfg: dict[str, Any],
    timeout: int,
    checked_at: str,
) -> bool:
    gold_cfg = cfg.get("automation", {}).get("oroInternacional", {})
    status_entry = data["sourcesStatus"]["oroInternacional"]
    status_entry["lastCheckedAt"] = checked_at

    if not gold_cfg.get("enabled", True):
        status_entry["detail"] = "Fuente de oro internacional deshabilitada en config.json."
        return False

    spot_url = (
        os.environ.get("XAUS_SPOT_API_URL")
        or gold_cfg.get("xausSpotUrl")
        or "https://xaus.com/api/v1/spot?compact=1"
    )
    intraday_url = (
        os.environ.get("XAUS_INTRADAY_API_URL")
        or gold_cfg.get("xausIntradayUrl")
        or "https://xaus.com/api/v1/intraday?symbol=xau&hours=24"
    )
    history_url = (
        os.environ.get("XAUS_HISTORY_API_URL")
        or gold_cfg.get("xausHistoryUrl")
        or "https://xaus.com/api/v1/history"
    )

    gold_block = data["oroInternacional"]

    try:
        spot_payload = http_get_json(spot_url, timeout=timeout)
        if not isinstance(spot_payload, dict):
            raise ValueError("Respuesta inesperada de XAUS /spot.")

        data_state = spot_payload.get("data_state") if isinstance(spot_payload.get("data_state"), dict) else {}
        state_status = data_state.get("status")
        if state_status not in ("fresh", "stale", "unavailable"):
            state_status = "stale" if spot_payload.get("stale") is True else "fresh"

        if state_status == "unavailable":
            raise ValueError("XAUS /spot reportó data_state.status = unavailable.")

        xau_obj = spot_payload.get("xau") if isinstance(spot_payload.get("xau"), dict) else {}
        spot_usd = (
            parse_number(spot_payload.get("spot_usd_oz"))
            or parse_number(xau_obj.get("price"))
            or parse_number(spot_payload.get("price"))
        )
        if spot_usd is None or spot_usd < 500 or spot_usd > 25000:
            raise ValueError("Precio XAU/USD de XAUS ausente o fuera de rango.")

        as_of = (
            data_state.get("as_of")
            or spot_payload.get("price_as_of")
            or spot_payload.get("updated_at")
            or checked_at
        )
        updated_at = (
            spot_payload.get("updated_at")
            if isinstance(spot_payload.get("updated_at"), str) and spot_payload.get("updated_at")
            else checked_at
        )

        intraday_payload = None
        try:
            intraday_payload = http_get_json(intraday_url, timeout=timeout)
        except Exception as exc:
            print(f"[WARN] XAUS /intraday falló: {exc}", file=sys.stderr)

        history_payload = None
        try:
            history_payload = http_get_json(history_url, timeout=timeout)
        except Exception as exc:
            print(f"[WARN] XAUS /history falló: {exc}", file=sys.stderr)

        rounded_spot = round(spot_usd, 2)
        metrics = compute_xaus_metrics(rounded_spot, str(as_of), intraday_payload, history_payload)
        has_momentum = any(v is not None for v in metrics.values())
        hm = format_ba_hm(str(as_of))

        gold_block["spotUsd"] = rounded_spot
        gold_block["spotSource"] = "file"
        gold_block["spotSourceLabel"] = "XAUS · Diferido" if state_status == "stale" else "XAUS · Archivo"
        gold_block["updated_at"] = updated_at
        gold_block["dataStateStatus"] = state_status
        gold_block["asOf"] = str(as_of)
        gold_block["change_24h_abs"] = metrics["change_24h_abs"]
        gold_block["change_24h_pct"] = metrics["change_24h_pct"]
        gold_block["ytd_return_pct"] = metrics["ytd_return_pct"]
        gold_block["one_year_return_pct"] = metrics["one_year_return_pct"]
        gold_block["volatility_30d_pct"] = metrics["volatility_30d_pct"]
        gold_block["marketMomentumSource"] = "live" if has_momentum else "snapshot"
        gold_block["marketMomentumLabel"] = (
            f"XAUS · Diferido {hm}"
            if state_status == "stale"
            else (f"XAUS · {hm}" if has_momentum else "XAUS · Sin métricas")
        )
        gold_block["marketMomentumUpdatedAt"] = str(as_of)
        gold_block["status"] = "ok"

        status_entry["ok"] = True
        status_entry["state"] = "ok"
        status_entry["lastSuccessAt"] = checked_at
        status_entry["detail"] = (
            f"XAUS actualizado (USD {rounded_spot:.2f} · {state_status} · "
            f"24h {metrics['change_24h_pct']}% · YTD {metrics['ytd_return_pct']}% · "
            f"1a {metrics['one_year_return_pct']}% · Vol30d {metrics['volatility_30d_pct']}%)."
        )
        return True
    except Exception as exc:
        status_entry["ok"] = False
        status_entry["state"] = "preserved_on_error"
        status_entry["detail"] = (
            f"Error al consultar XAUS ({exc}). Último valor válido conservado."
        )
        return False


# ---------------------------------------------------------------------------
# 3. Banco Ciudad · Oro (Oro Compra 24K/18K/14K + Lingotes Venta 1g/10g/50g)
# ---------------------------------------------------------------------------
def extract_banco_ciudad_oro_from_text(text: str) -> dict[str, dict[str, float]]:
    found_karats: dict[str, float] = {}
    for karat in KARAT_KEYS:
        escaped = re.escape(karat)
        pattern = rf"\b{escaped}\b[^0-9$]{{0,40}}\$?\s*([0-9]{{2,3}}(?:\.[0-9]{{3}})+,[0-9]{{2}})"
        m = re.search(pattern, text, flags=re.IGNORECASE)
        if m:
            val = parse_number(m.group(1))
            if val is not None:
                found_karats[karat] = round(val, 2)

    found_ingots: dict[str, float] = {}
    for ingot in INGOT_KEYS:
        grams = ingot.replace("g", "")
        pattern = (
            rf"\b{grams}\s*(?:g|gr|grs|gramos?)\b[^0-9$]{{0,45}}\$?\s*"
            rf"([0-9]{{1,3}}(?:\.[0-9]{{3}})+,[0-9]{{2}})"
        )
        m = re.search(pattern, text, flags=re.IGNORECASE)
        if m:
            val = parse_number(m.group(1))
            if val is not None:
                found_ingots[ingot] = round(val, 2)

    return {"karats": found_karats, "ingots": found_ingots}


def update_banco_ciudad_oro(
    data: dict[str, Any],
    cfg: dict[str, Any],
    timeout: int,
    checked_at: str,
) -> bool:
    bc_cfg = cfg.get("automation", {}).get("bancoCiudadOro", {})
    status_entry = data["sourcesStatus"]["bancoCiudadOro"]
    status_entry["lastCheckedAt"] = checked_at

    if not bc_cfg.get("enabled", True):
        status_entry["detail"] = "Fuente Banco Ciudad Oro deshabilitada en config.json."
        return False

    endpoint_url = os.environ.get("BANCO_CIUDAD_ORO_API_URL") or bc_cfg.get("endpointUrl", "")
    web_url = (
        os.environ.get("BANCO_CIUDAD_ORO_URL")
        or bc_cfg.get("webUrl")
        or "https://subastas.bancociudad.com.ar"
    )

    block = data["bancoCiudadOro"]
    # Keep strictly 24K/18K/14K karats and 1g/10g/50g ingots
    block["oroCompraPorGramo"] = {
        k: block.get("oroCompraPorGramo", {}).get(k)
        for k in KARAT_KEYS
        if block.get("oroCompraPorGramo", {}).get(k) is not None
    }
    block["lingotesVenta"] = {
        k: block.get("lingotesVenta", {}).get(k)
        for k in INGOT_KEYS
        if block.get("lingotesVenta", {}).get(k) is not None
    }

    if endpoint_url:
        try:
            payload = http_get_json(endpoint_url, timeout=timeout)
            if not isinstance(payload, dict):
                raise ValueError("JSON de Banco Ciudad Oro inválido.")
            updated = 0
            oro_map = payload.get("oroCompraPorGramo") or payload.get("compra") or {}
            if isinstance(oro_map, dict):
                for k in KARAT_KEYS:
                    v = parse_number(oro_map.get(k))
                    if v is not None:
                        block["oroCompraPorGramo"][k] = round(v, 2)
                        updated += 1
            ling_map = payload.get("lingotesVenta") or payload.get("lingotes_venta") or {}
            if isinstance(ling_map, dict):
                for k in INGOT_KEYS:
                    v = parse_number(ling_map.get(k))
                    if v is not None:
                        block["lingotesVenta"][k] = round(v, 2)
                        updated += 1

            if updated == 0:
                raise ValueError("El endpoint JSON no contenía cotizaciones válidas.")

            block["updatedAt"] = checked_at
            block["status"] = "ok"
            status_entry["ok"] = True
            status_entry["state"] = "ok"
            status_entry["lastSuccessAt"] = checked_at
            status_entry["detail"] = f"Actualizado desde endpoint JSON ({updated} valores)."
            return True
        except Exception as exc:
            status_entry["ok"] = False
            status_entry["state"] = "preserved_on_error"
            status_entry["detail"] = (
                f"Error en endpoint Banco Ciudad Oro ({exc}). Últimos valores válidos conservados."
            )
            return False

    try:
        html = http_get_text(web_url, timeout=timeout)
        plain = strip_html(html)
        extracted = extract_banco_ciudad_oro_from_text(plain)
        karats = extracted["karats"]
        ingots = extracted["ingots"]

        total_found = len(karats) + len(ingots)
        if len(karats) < 2 and len(ingots) < 2:
            raise ValueError(
                "No se detectaron tablas estáticas (contenido dinámico JS o cambio HTML)."
            )

        for k, v in karats.items():
            block["oroCompraPorGramo"][k] = v
        for k, v in ingots.items():
            block["lingotesVenta"][k] = v

        block["updatedAt"] = checked_at
        block["status"] = "ok"
        status_entry["ok"] = True
        status_entry["state"] = "ok"
        status_entry["lastSuccessAt"] = checked_at
        status_entry["detail"] = (
            f"Tablas extraídas de Subastas Online ({total_found} valores actualizados)."
        )
        return True
    except Exception as exc:
        status_entry["ok"] = False
        status_entry["state"] = "preserved_on_error"
        status_entry["detail"] = (
            f"Subastas Online no legible directamente ({exc}). Se conservaron los últimos valores válidos."
        )
        return False


# ---------------------------------------------------------------------------
# 4. Olivares Group (strict container-scoped scraper for olivaresgroup.com)
# ---------------------------------------------------------------------------
def validate_olivares_gold_quotes(
    quotes: dict[str, dict[str, float]],
) -> bool:
    """
    Physical sanity & strict karat association validation:
    - All 3 karats (oro24k, oro18k, oro14k) must have positive compra & venta.
    - Strict descending purity invariant: 24K > 18K > 14K for both compra and venta.
    - Spread sanity: venta >= compra for every karat.
    """
    for k in OLIVARES_METAL_KEYS:
        item = quotes.get(k)
        if not item:
            return False
        c = item.get("compra")
        v = item.get("venta")
        if c is None or v is None or c <= 0 or v <= 0 or v < c:
            return False

    c24, v24 = quotes["oro24k"]["compra"], quotes["oro24k"]["venta"]
    c18, v18 = quotes["oro18k"]["compra"], quotes["oro18k"]["venta"]
    c14, v14 = quotes["oro14k"]["compra"], quotes["oro14k"]["venta"]

    return (c24 > c18 > c14) and (v24 > v18 > v14)


def extract_olivares_from_html(html: str) -> dict[str, dict[str, float]] | None:
    """
    Strictly extract 24k, 18k, 14k Compra & Venta from olivaresgroup.com WITHOUT
    blindly reading sequential '$' values across mixed DOM cells.
    """
    # Isolate the "#cotizacion" -> "Oro" section before "Alhajas" / "Plata"
    sec_match = re.search(
        r'id=["\']cotizacion["\'].*?<h1[^>]*>\s*Oro\s*</h1>(.*?)<h1[^>]*>\s*(?:Alhajas|Plata)',
        html,
        flags=re.IGNORECASE | re.DOTALL,
    )
    oro_html = sec_match.group(1) if sec_match else html

    # Strategy A (primary): Exact Webflow grid-6 cell mapping verified on olivaresgroup.com
    # Note: In Webflow's grid-6, DOM order puts text-block-10 (14k Compra) before text-block-8 (18k Compra)
    # because CSS grid-area repositions text-block-8. Mapping each explicit class prevents mixing 18k/14k.
    grid_match = re.search(
        r'<div[^>]*class=["\'][^"\']*grid-6[^"\']*["\'][^>]*>(.*?</div>)\s*</div>',
        oro_html,
        flags=re.IGNORECASE | re.DOTALL,
    )
    if grid_match:
        grid_inner = grid_match.group(1)
        cell_map = {
            "text-block-6": ("oro24k", "compra"),
            "text-block-7": ("oro24k", "venta"),
            "text-block-8": ("oro18k", "compra"),
            "text-block-9": ("oro18k", "venta"),
            "text-block-10": ("oro14k", "compra"),
            "text-block-11": ("oro14k", "venta"),
        }
        extracted: dict[str, dict[str, float]] = {k: {} for k in OLIVARES_METAL_KEYS}

        for cls_name, (metal_key, side) in cell_map.items():
            cell_re = re.compile(
                rf'<div[^>]*class=["\'][^"\']*\b{re.escape(cls_name)}\b[^"\']*["\'][^>]*>(.*?)</div>',
                flags=re.IGNORECASE | re.DOTALL,
            )
            cm = cell_re.search(grid_inner)
            if not cm:
                continue
            cell_text = strip_html(cm.group(1))
            if side not in cell_text.lower():
                continue
            price_m = re.search(r"\$\s*([0-9][0-9.,]*)", cell_text)
            if not price_m:
                continue
            val = parse_number(price_m.group(1))
            if val is not None:
                extracted[metal_key][side] = round(val, 2)

        if validate_olivares_gold_quotes(extracted):
            return extracted

    # Strategy B (resilient card-scoped fallback if Webflow redesigns into per-karat cards):
    # Each card container must explicitly contain a single karat label (24k, 18k, or 14k)
    # along with its own "Compra $..." and "Venta $...".
    card_extracted: dict[str, dict[str, float]] = {}
    karat_specs = (("oro24k", r"24\s*k"), ("oro18k", r"18\s*k"), ("oro14k", r"14\s*k"))
    for metal_key, k_pat in karat_specs:
        # Match a bounded container after the karat label that does NOT cross another karat label
        other_pat = "|".join(p for mk, p in karat_specs if mk != metal_key)
        pattern = re.compile(
            rf"(?:^|>|\s){k_pat}\b(?P<body>(?:(?!(?:{other_pat})\b).){{1,450}})",
            flags=re.IGNORECASE | re.DOTALL,
        )
        m = pattern.search(oro_html)
        if not m:
            continue
        body_text = strip_html(m.group("body"))
        cm = re.search(r"Compra\s*:?\s*\$\s*([0-9][0-9.,]*)", body_text, flags=re.IGNORECASE)
        vm = re.search(r"Venta\s*:?\s*\$\s*([0-9][0-9.,]*)", body_text, flags=re.IGNORECASE)
        if cm and vm:
            c_val = parse_number(cm.group(1))
            v_val = parse_number(vm.group(1))
            if c_val is not None and v_val is not None:
                card_extracted[metal_key] = {
                    "compra": round(c_val, 2),
                    "venta": round(v_val, 2),
                }

    if validate_olivares_gold_quotes(card_extracted):
        return card_extracted

    return None


def update_olivares_group(
    data: dict[str, Any],
    cfg: dict[str, Any],
    timeout: int,
    checked_at: str,
) -> bool:
    og_cfg = cfg.get("automation", {}).get("olivaresGroup", {})
    manual_cfg = cfg.get("manualOlivaresPrices", {})
    status_entry = data["sourcesStatus"]["olivaresGroup"]
    status_entry["lastCheckedAt"] = checked_at

    if not og_cfg.get("enabled", True):
        status_entry["detail"] = "Fuente Olivares Group deshabilitada en config.json."
        return False

    mode = os.environ.get("OLIVARES_OVERRIDE_MODE") or og_cfg.get(
        "overrideMode", "olivares_web"
    )
    metales = data["olivaresGroup"]["metales"]

    # Optional direct JSON URL (if configured)
    olivares_json_url = (
        os.environ.get("OLIVARES_JSON_URL")
        or cfg.get("olivares_json_url", "")
    ).strip()

    if olivares_json_url:
        try:
            payload = http_get_json(olivares_json_url, timeout=timeout)
            if not isinstance(payload, dict):
                raise ValueError("JSON de Olivares Group inválido.")
            container = payload.get("metales") if isinstance(payload.get("metales"), dict) else payload
            parsed_quotes: dict[str, dict[str, float]] = {}
            aliases = {
                "oro24k": ("oro24k", "24K", "24k"),
                "oro18k": ("oro18k", "18K", "18k"),
                "oro14k": ("oro14k", "14K", "14k"),
            }
            for metal_key, keys in aliases.items():
                for alias in keys:
                    node = container.get(alias)
                    if isinstance(node, dict):
                        c = parse_number(node.get("compra"))
                        v = parse_number(node.get("venta"))
                        if c is not None and v is not None:
                            parsed_quotes[metal_key] = {"compra": round(c, 2), "venta": round(v, 2)}
                            break
            if not validate_olivares_gold_quotes(parsed_quotes):
                raise ValueError("JSON de Olivares Group incompleto o inconsistente.")

            for mk in OLIVARES_METAL_KEYS:
                metales[mk]["compra"] = parsed_quotes[mk]["compra"]
                metales[mk]["venta"] = parsed_quotes[mk]["venta"]
            data["olivaresGroup"]["configured"] = True
            data["olivaresGroup"]["source_status"] = "Web · En vivo"
            data["olivaresGroup"]["updatedAt"] = checked_at
            data["olivaresGroup"]["status"] = "ok"
            status_entry["ok"] = True
            status_entry["state"] = "ok"
            status_entry["lastSuccessAt"] = checked_at
            status_entry["detail"] = f"Actualizado desde olivares_json_url ({olivares_json_url})."
            return True
        except Exception as exc:
            print(f"[WARN] olivares_json_url falló ({exc}); continuando con modo {mode}.", file=sys.stderr)

    if mode == "google_sheets":
        sheets_url = os.environ.get("OLIVARES_SHEETS_URL") or og_cfg.get(
            "googleSheetsCsvUrl", ""
        )
        if not sheets_url:
            status_entry["ok"] = False
            status_entry["state"] = "preserved_on_error"
            status_entry["detail"] = "Modo google_sheets activo sin URL configurada."
            return False

        try:
            csv_text = http_get_text(sheets_url, timeout=timeout)
            reader = csv.DictReader(io.StringIO(csv_text))
            key_aliases = {
                "oro24k": "oro24k",
                "oro 24k": "oro24k",
                "24k": "oro24k",
                "oro18k": "oro18k",
                "oro 18k": "oro18k",
                "18k": "oro18k",
                "oro14k": "oro14k",
                "oro 14k": "oro14k",
                "14k": "oro14k",
            }
            updated = 0
            for row in reader:
                norm_row = {
                    (k or "").strip().lower(): (v or "").strip() for k, v in row.items()
                }
                raw_metal = (
                    norm_row.get("metal")
                    or norm_row.get("id")
                    or norm_row.get("producto")
                    or ""
                ).lower()
                metal_key = key_aliases.get(raw_metal)
                if not metal_key or metal_key not in metales:
                    continue
                compra = parse_number(norm_row.get("compra"))
                venta = parse_number(norm_row.get("venta"))
                if compra is None and venta is None:
                    continue
                if compra is not None:
                    metales[metal_key]["compra"] = round(compra, 2)
                if venta is not None:
                    metales[metal_key]["venta"] = round(venta, 2)
                if norm_row.get("moneda") in ("ARS", "USD"):
                    data["olivaresGroup"]["currency"] = norm_row["moneda"]
                updated += 1

            if updated == 0:
                raise ValueError("El CSV de Google Sheets no contenía filas válidas.")

            data["olivaresGroup"]["configured"] = True
            data["olivaresGroup"]["source_status"] = "Planilla"
            data["olivaresGroup"]["updatedAt"] = checked_at
            data["olivaresGroup"]["status"] = "ok"
            status_entry["ok"] = True
            status_entry["state"] = "ok"
            status_entry["lastSuccessAt"] = checked_at
            status_entry["detail"] = f"Precios actualizados desde Google Sheets ({updated} kilates)."
            return True
        except Exception as exc:
            status_entry["ok"] = False
            status_entry["state"] = "preserved_on_error"
            status_entry["detail"] = f"Error al leer Google Sheets ({exc}). Valores previos conservados."
            return False

    if mode == "manual_config":
        has_any = False
        for metal_key in OLIVARES_METAL_KEYS:
            manual_item = manual_cfg.get(metal_key)
            if not isinstance(manual_item, dict):
                continue
            compra = parse_number(manual_item.get("compra"))
            venta = parse_number(manual_item.get("venta"))
            if compra is not None:
                metales[metal_key]["compra"] = round(compra, 2)
                has_any = True
            if venta is not None:
                metales[metal_key]["venta"] = round(venta, 2)
                has_any = True

        if manual_cfg.get("currency") in ("ARS", "USD"):
            data["olivaresGroup"]["currency"] = manual_cfg["currency"]

        if has_any:
            data["olivaresGroup"]["configured"] = True
            data["olivaresGroup"]["source_status"] = "Configuración"
            data["olivaresGroup"]["status"] = "manual"
            status_entry["ok"] = True
            status_entry["state"] = "manual"
            status_entry["detail"] = "Precios cargados desde public/config.json."
        return False

    # Default mode: "olivares_web" — scrape https://www.olivaresgroup.com/
    page_url = (
        os.environ.get("OLIVARES_PAGE_URL")
        or cfg.get("olivares_page_url")
        or "https://www.olivaresgroup.com/"
    ).strip()

    try:
        html = http_get_text(page_url, timeout=timeout)
        extracted = extract_olivares_from_html(html)
        if extracted is None:
            raise ValueError(
                "No se pudo verificar con certeza la asociación 24K/18K/14K (Compra/Venta) en el HTML."
            )

        for mk in OLIVARES_METAL_KEYS:
            metales[mk]["compra"] = extracted[mk]["compra"]
            metales[mk]["venta"] = extracted[mk]["venta"]

        data["olivaresGroup"]["configured"] = True
        data["olivaresGroup"]["source"] = "olivaresgroup.com"
        data["olivaresGroup"]["source_status"] = "Web · En vivo"
        data["olivaresGroup"]["updatedAt"] = checked_at
        data["olivaresGroup"]["status"] = "ok"

        status_entry["ok"] = True
        status_entry["state"] = "ok"
        status_entry["lastSuccessAt"] = checked_at
        status_entry["detail"] = (
            f"Extraído de {page_url} "
            f"(24K {extracted['oro24k']['compra']:.0f}/{extracted['oro24k']['venta']:.0f} · "
            f"18K {extracted['oro18k']['compra']:.0f}/{extracted['oro18k']['venta']:.0f} · "
            f"14K {extracted['oro14k']['compra']:.0f}/{extracted['oro14k']['venta']:.0f})."
        )
        return True
    except Exception as exc:
        # STRICT SAFETY: never overwrite valid values with 0 or null on scraping failure
        status_entry["ok"] = False
        status_entry["state"] = "preserved_on_error"
        status_entry["detail"] = (
            f"No se pudo leer {page_url} ({exc}). Últimos valores válidos conservados."
        )
        print(f"[ERROR] Olivares Group scraper: {exc}", file=sys.stderr)
        return False


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Actualiza public/cotizaciones.json para OG Olivares Group."
    )
    parser.add_argument("--config", type=Path, default=DEFAULT_CONFIG_PATH)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_PATH)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    cfg = load_json_file(args.config)
    data = load_json_file(args.output)
    if not data:
        print(f"ERROR: No se encontró archivo base válido en {args.output}", file=sys.stderr)
        return 1

    timeout = int(cfg.get("automation", {}).get("requestTimeoutSeconds", 15))
    checked_at = now_ba_iso()

    display_cfg = cfg.get("display", {})
    if display_cfg.get("olivaresDisplayMode") in ("compra_venta", "unico"):
        data["olivaresGroup"]["displayMode"] = display_cfg["olivaresDisplayMode"]

    any_live_update = False
    any_live_update |= update_dolar_blue(data, cfg, timeout, checked_at)
    any_live_update |= update_gold_international(data, cfg, timeout, checked_at)
    any_live_update |= update_banco_ciudad_oro(data, cfg, timeout, checked_at)
    any_live_update |= update_olivares_group(data, cfg, timeout, checked_at)

    if any_live_update:
        data["updatedAt"] = checked_at

    if args.dry_run:
        print(json.dumps(data["sourcesStatus"], ensure_ascii=False, indent=2))
        return 0

    atomic_write_json(args.output, data)
    print(f"Cotizaciones procesadas ({checked_at}). Live update: {any_live_update}")
    for key, st in data["sourcesStatus"].items():
        print(f"  - {key}: [{st['state']}] {st['detail']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

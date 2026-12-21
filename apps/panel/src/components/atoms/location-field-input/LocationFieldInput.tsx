import {useEffect, useId, useRef, useState} from "react";
import {Map} from "@spica/ui-kit";
import type {TypeChangeEvent} from "@spica/ui-kit/dist/custom-hooks/useInputRepresenter";
import FieldShell from "../field-shell/FieldShell";
import {useReportFieldIssue} from "../../../contexts/FieldIssuesContext";
import {toGeoPoint, toLatLng, type GeoPoint, type LatLng} from "../../../domain/fields/location";
import styles from "./LocationFieldInput.module.scss";

interface LocationFieldInputProps {
  fieldKey: string;
  title?: string;
  description?: string;
  value?: unknown;
  onChange?: (event: TypeChangeEvent<GeoPoint | null>) => void;
}

const coordText = (value?: number) => (value === undefined ? "" : String(value));

const parseCoordinate = (text: string, limit: number) => {
  const trimmed = text.trim().replace(",", ".");
  if (trimmed === "") return {value: undefined, valid: true};
  const value = Number(trimmed);
  return {value, valid: Number.isFinite(value) && Math.abs(value) <= limit};
};

const LocationFieldInput = ({fieldKey, title, description, value, onChange}: LocationFieldInputProps) => {
  const latId = useId();
  const lngId = useId();
  const coords = toLatLng(value);
  const [lat, setLat] = useState(coordText(coords?.lat));
  const [lng, setLng] = useState(coordText(coords?.lng));
  const [mapVersion, setMapVersion] = useState(0);
  const lastEmitted = useRef<string>(JSON.stringify(coords ?? null));

  useEffect(() => {
    const serialized = JSON.stringify(coords ?? null);
    if (serialized === lastEmitted.current) return;
    lastEmitted.current = serialized;
    setLat(coordText(coords?.lat));
    setLng(coordText(coords?.lng));
    setMapVersion(version => version + 1);
  }, [coords?.lat, coords?.lng]);

  const emit = (next: LatLng | null, fromMap = false) => {
    lastEmitted.current = JSON.stringify(next);
    if (!fromMap) setMapVersion(version => version + 1);
    onChange?.({key: fieldKey, value: next ? (toGeoPoint(next) as GeoPoint) : null});
  };

  const latParsed = parseCoordinate(lat, 90);
  const lngParsed = parseCoordinate(lng, 180);
  const partial = (lat.trim() === "") !== (lng.trim() === "");
  const issue = !latParsed.valid
    ? "Latitude must be between -90 and 90"
    : !lngParsed.valid
      ? "Longitude must be between -180 and 180"
      : partial
        ? "Enter both latitude and longitude"
        : null;
  useReportFieldIssue(fieldKey, issue);

  const handleText = (nextLat: string, nextLng: string) => {
    setLat(nextLat);
    setLng(nextLng);
    const a = parseCoordinate(nextLat, 90);
    const b = parseCoordinate(nextLng, 180);
    if (!a.valid || !b.valid) return;
    if (a.value === undefined && b.value === undefined) emit(null);
    else if (a.value !== undefined && b.value !== undefined) emit({lat: a.value, lng: b.value});
  };

  const handleMapClick = (next: LatLng) => {
    const rounded = {lat: Number(next.lat.toFixed(6)), lng: Number(next.lng.toFixed(6))};
    setLat(String(rounded.lat));
    setLng(String(rounded.lng));
    emit(rounded, true);
  };

  return (
    <FieldShell
      label={title}
      description={description}
      actions={
        coords && (
          <button type="button" className={styles.clear} onClick={() => handleText("", "")}>
            Clear
          </button>
        )
      }
    >
      <div className={styles.location}>
        <div className={styles.mapFrame}>
          <Map
            key={mapVersion}
            coordinates={coords}
            zoom={coords ? 13 : 2}
            scrollWheelZoom={false}
            onChange={handleMapClick}
            className={styles.map}
          />
          {!coords && (
            <div className={styles.emptyHint}>No location set. Click the map to place a pin.</div>
          )}
          <a
            className={styles.attribution}
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
          >
            © OpenStreetMap contributors
          </a>
        </div>
        <div className={styles.coords}>
          <label className={styles.coord} htmlFor={latId}>
            <span>Latitude</span>
            <input
              id={latId}
              className={`${styles.input} ${latParsed.valid ? "" : styles.invalid}`}
              inputMode="decimal"
              value={lat}
              placeholder="e.g. 41.0082"
              onChange={event => handleText(event.target.value, lng)}
              aria-invalid={!latParsed.valid}
            />
          </label>
          <label className={styles.coord} htmlFor={lngId}>
            <span>Longitude</span>
            <input
              id={lngId}
              className={`${styles.input} ${lngParsed.valid ? "" : styles.invalid}`}
              inputMode="decimal"
              value={lng}
              placeholder="e.g. 28.9784"
              onChange={event => handleText(lat, event.target.value)}
              aria-invalid={!lngParsed.valid}
            />
          </label>
        </div>
        {issue && <div className={styles.issue}>{issue}</div>}
      </div>
    </FieldShell>
  );
};

export default LocationFieldInput;

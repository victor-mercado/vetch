/**
 * The Onion Skinning tab of the options popup (SnapSettings.jsx): which frames are shown and how, and the reference
 * image. Settings are in onion-state.js; onion-skin.js draws them.
 */
import { useState, useSyncExternalStore } from 'react';
import {
  getOnionState, subscribeToOnion, updateOnion, updateReference, chooseFrameFiles, addFrameUris,
  chooseReferenceImage, removeReferenceImage, setReferenceFromFile, setReferenceFromUri, MAX_FRAMES
} from './onion-state.js';
import { ColorSwatch, Row, Segmented, Stepper, Switch } from './OptionsControls.jsx';

const SOURCES = [['auto', 'Auto'], ['tabs', 'Open tabs'], ['folder', 'Folder'], ['list', 'My list']];
const SOURCE_HINTS = {
  auto: 'Open SVG tabs in tab order, or the SVGs in this folder if no other SVG is open',
  tabs: 'Open SVG tabs, in tab order',
  folder: 'SVGs in this file\'s folder, by name',
  list: 'Pictures and SVGs you choose, in this order',
};
const SOURCE_NAMES = { tabs: 'open tabs', folder: 'this folder', list: 'your list' };
const URI_LIST_TYPES = ['application/vnd.code.uri-list', 'text/uri-list'];

const fileName = uri => decodeURIComponent(String(uri).split(/[\\/]/).pop() || String(uri));
const folderName = uri => {
  const parts = decodeURIComponent(String(uri)).split(/[\\/]/);
  return parts.length > 1 ? parts[parts.length - 2] : '';
};

// What was dropped: links from VS Code's Explorer, and files from the computer
const readDrop = dataTransfer => {
  let uris = [];
  for (const type of URI_LIST_TYPES) {
    const list = dataTransfer.getData(type);
    if (list) {
      uris = list.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
      break;
    }
  }
  return { uris, files: [...(dataTransfer.files || [])] };
};

const acceptsDrop = dataTransfer =>
  [...dataTransfer.types].some(type => type === 'Files' || URI_LIST_TYPES.includes(type));

// Drop handlers for a zone; drops never reach the drawing behind the popup
const dropZone = (onDrop, setOver) => ({
  onDragOver: event => {
    if (!acceptsDrop(event.dataTransfer)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    setOver(true);
  },
  onDragLeave: () => setOver(false),
  onDrop: event => {
    event.preventDefault();
    event.stopPropagation();
    setOver(false);
    onDrop(readDrop(event.dataTransfer));
  },
});

function FramesInUse({ frames, on }) {
  if (!on) return null;
  const { previous, next, source } = frames;
  if (previous.length === 0 && next.length === 0) {
    return <p className="vetch-onion-in-use">No other frames found{SOURCE_NAMES[source] ? ` in ${SOURCE_NAMES[source]}` : ''}.</p>;
  }
  return (
    <div className="vetch-onion-in-use">
      <span className="vetch-onion-in-use-source">Showing from {SOURCE_NAMES[source] || 'files'}:</span>
      {previous.length > 0 && (
        <span><span aria-hidden="true">← </span>{[...previous].reverse().map(frame => frame.name).join(', ')}</span>
      )}
      {next.length > 0 && <span>{next.map(frame => frame.name).join(', ')}<span aria-hidden="true"> →</span></span>}
    </div>
  );
}

function FrameList({ list }) {
  const [dragging, setDragging] = useState(null);
  const [over, setOver] = useState(false);
  const move = (from, to) => {
    if (from === to || from === null) return;
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    updateOnion({ list: next });
  };

  return (
    <div
      className={`vetch-onion-list${over ? ' vetch-drop-over' : ''}`}
      {...dropZone(({ uris }) => uris.length && addFrameUris(uris), setOver)}
    >
      {list.length === 0 && (
        <p className="vetch-onion-list-empty">No files yet. Add some, or Shift-drag them here from the Explorer.</p>
      )}
      {list.map((uri, index) => (
        <div
          className={`vetch-onion-list-item${dragging === index ? ' vetch-onion-list-dragging' : ''}`}
          draggable
          key={uri}
          onDragEnd={() => setDragging(null)}
          onDragOver={event => {
            if (dragging === null) return;
            event.preventDefault();
            event.stopPropagation();
          }}
          onDragStart={event => {
            setDragging(index);
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('application/x-vetch-frame', String(index));
          }}
          onDrop={event => {
            if (dragging === null) return;
            event.preventDefault();
            event.stopPropagation();
            move(dragging, index);
            setDragging(null);
          }}
        >
          <span aria-hidden="true" className="vetch-onion-list-handle">⠿</span>
          <span className="vetch-onion-list-name">
            {fileName(uri)}
            <span className="vetch-snap-option-hint">{folderName(uri)}</span>
          </span>
          <button
            aria-label={`Move ${fileName(uri)} up`}
            className="vetch-icon-button"
            disabled={index === 0}
            type="button"
            onClick={() => move(index, index - 1)}
          >
            ↑
          </button>
          <button
            aria-label={`Remove ${fileName(uri)}`}
            className="vetch-icon-button"
            type="button"
            onClick={() => updateOnion({ list: list.filter((_, i) => i !== index) })}
          >
            ×
          </button>
        </div>
      ))}
      <button className="vetch-modal-button-secondary vetch-onion-add" type="button" onClick={chooseFrameFiles}>
        Add Files…
      </button>
    </div>
  );
}

function ReferenceImage({ reference, referenceUrl }) {
  const [over, setOver] = useState(false);
  const zone = dropZone(({ uris, files }) => {
    if (files.length) setReferenceFromFile(files[0]);
    else if (uris.length) setReferenceFromUri(uris[0]);
  }, setOver);

  if (!reference) {
    return (
      <div className={`vetch-reference-drop${over ? ' vetch-drop-over' : ''}`} {...zone}>
        <span>Drop a picture or SVG here</span>
        <button className="vetch-modal-button-secondary" type="button" onClick={chooseReferenceImage}>Choose…</button>
      </div>
    );
  }
  const getReference = () => getOnionState().reference || reference;
  return (
    <div className={`vetch-snap-group vetch-reference${over ? ' vetch-drop-over' : ''}`} {...zone}>
      <div className="vetch-reference-file">
        {referenceUrl && <img alt="" className="vetch-reference-thumbnail" draggable={false} src={referenceUrl} />}
        <span className="vetch-onion-list-name">{reference.name}</span>
        <button className="vetch-modal-button-secondary" type="button" onClick={chooseReferenceImage}>Replace…</button>
        <button className="vetch-modal-button-secondary" type="button" onClick={removeReferenceImage}>Remove</button>
      </div>
      <Switch
        checked={reference.visible !== false}
        label="Show"
        onChange={visible => updateReference({ visible })}
      />
      <Row label="Opacity (%)">
        <Stepper
          getValue={() => getReference().opacity ?? 50}
          label="reference image opacity"
          max={100}
          min={0}
          step={5}
          value={reference.opacity ?? 50}
          onChange={opacity => updateReference({ opacity })}
        />
      </Row>
      <Row hint="In pixels from the origin, right and up" label="Position">
        <div className="vetch-reference-position">
          <Stepper
            getValue={() => getReference().x || 0}
            label="reference image X"
            max={100000}
            min={-100000}
            value={reference.x || 0}
            onChange={x => updateReference({ x })}
          />
          <Stepper
            getValue={() => getReference().y || 0}
            label="reference image Y"
            max={100000}
            min={-100000}
            value={reference.y || 0}
            onChange={y => updateReference({ y })}
          />
        </div>
      </Row>
      <Row label="Size (%)">
        <Stepper
          getValue={() => getReference().scale ?? 100}
          label="reference image size"
          max={10000}
          min={1}
          step={5}
          value={reference.scale ?? 100}
          onChange={scale => updateReference({ scale })}
        />
      </Row>
    </div>
  );
}

export default function OnionSettings() {
  const { onion, frames, reference, referenceUrl } = useSyncExternalStore(subscribeToOnion, getOnionState);
  const current = () => getOnionState().onion;

  return (
    <>
      <div className="vetch-snap-group vetch-snap-master">
        <Switch
          checked={onion.on}
          hint="Also the onion button, or the O key"
          label="Onion skinning"
          onChange={on => updateOnion({ on })}
        />
      </div>

      <div className={`vetch-snap-sections${onion.on ? '' : ' vetch-snap-sections-off'}`}>
        <div className="vetch-snap-section-title">Frames</div>
        <Segmented
          label="Frames from"
          options={SOURCES}
          value={onion.source}
          onChange={source => updateOnion({ source })}
        />
        <p className="vetch-onion-source-hint">{SOURCE_HINTS[onion.source]}</p>
        {onion.source === 'list' && <FrameList list={onion.list} />}
        <FramesInUse frames={frames} on={onion.on} />

        <Row label="Previous frames">
          <Stepper
            getValue={() => current().previous}
            label="previous frames"
            max={MAX_FRAMES}
            min={0}
            value={onion.previous}
            onChange={previous => updateOnion({ previous })}
          />
        </Row>
        <Row label="Next frames">
          <Stepper
            getValue={() => current().next}
            label="next frames"
            max={MAX_FRAMES}
            min={0}
            value={onion.next}
            onChange={next => updateOnion({ next })}
          />
        </Row>
        <div className="vetch-onion-switch">
          <Switch
            checked={onion.wrap}
            hint="After the last frame comes the first, for looping animations"
            label="Wrap around"
            onChange={wrap => updateOnion({ wrap })}
          />
        </div>

        <div className="vetch-snap-section-title">Look</div>
        <Row hint="Of the nearest frames" label="Opacity (%)">
          <Stepper
            getValue={() => current().opacity}
            label="onion skin opacity"
            max={100}
            min={0}
            step={5}
            value={onion.opacity}
            onChange={opacity => updateOnion({ opacity })}
          />
        </Row>
        <Row hint="Less for each frame further away" label="Opacity step (%)">
          <Stepper
            getValue={() => current().step}
            label="onion skin opacity step"
            max={100}
            min={0}
            step={5}
            value={onion.step}
            onChange={step => updateOnion({ step })}
          />
        </Row>
        <Row label="Mode">
          <Segmented
            label="Mode"
            options={[['merge', 'Merge'], ['tint', 'Tint']]}
            value={onion.mode}
            onChange={mode => updateOnion({ mode })}
          />
        </Row>
        <Row className={onion.mode === 'tint' ? '' : 'vetch-row-off'} label="Tint colors">
          <div className="vetch-tint-colors">
            <span>Previous</span>
            <ColorSwatch
              label="Tint color of previous frames"
              value={onion.tintPrevious}
              onChange={tintPrevious => updateOnion({ tintPrevious, mode: 'tint' })}
            />
            <span>Next</span>
            <ColorSwatch
              label="Tint color of next frames"
              value={onion.tintNext}
              onChange={tintNext => updateOnion({ tintNext, mode: 'tint' })}
            />
          </div>
        </Row>
        <Row label="Layering">
          <Segmented
            label="Layering"
            options={[['front', 'Front'], ['behind', 'Behind']]}
            value={onion.layering}
            onChange={layering => updateOnion({ layering })}
          />
        </Row>

        <div className="vetch-snap-section-title">Reference image</div>
        <p className="vetch-onion-source-hint">
          A picture to trace over, shown under the drawing in every editor. It isn&apos;t saved in your SVG.
        </p>
        <ReferenceImage reference={reference} referenceUrl={referenceUrl} />
      </div>
    </>
  );
}

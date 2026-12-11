/**
 * The Trace to Vector bar for the Vetch SVG editor. While an image is being traced, it covers the top of the
 * editor in place of the usual tools (which stay in place, hidden, so nothing moves; see index.css). The first row
 * has the settings, removing the background, and cancel and apply; the second row shows the colors the preview
 * uses. Changing a setting redraws the preview (see paint-editor.jsx and image-trace-session.js).
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {connect} from 'react-redux';
import {defineMessages, useIntl} from 'react-intl';

import Input from '../forms/input.jsx';
import Label from '../forms/label.jsx';
import LiveInputHOC from '../forms/live-input-hoc.jsx';
import InputGroup from '../input-group/input-group.jsx';
import LabeledIconButton from '../labeled-icon-button/labeled-icon-button.jsx';
import {hideLabel} from '../../lib/hide-label';
import {changeImageTraceOptions} from '../../reducers/image-trace';
import {applyImageTrace, cancelImageTrace} from '../../helper/image-trace-session';
import styles from './mode-tools.css';
import labelStyles from '../forms/label.css';

import removeBackgroundIcon from './icons/trace-remove-background.svg';
import cancelIcon from './icons/trace-cancel.svg';
import applyIcon from './icons/trace-apply.svg';

const LiveInput = LiveInputHOC(Input);

const messages = defineMessages({
    colors: {
        defaultMessage: 'Colors',
        description: 'Label for the most colors a traced image may use',
        id: 'paint.imageTrace.colors'
    },
    colorsTitle: {
        defaultMessage: 'Most colors the shapes may use, 2 to 100 (similar colors are merged, so it may be fewer)',
        description: 'Tooltip for the number of colors of a traced image',
        id: 'paint.imageTrace.colorsTitle'
    },
    detail: {
        defaultMessage: 'Detail',
        description: 'Label for how much detail a traced image keeps',
        id: 'paint.imageTrace.detail'
    },
    detailTitle: {
        defaultMessage: 'Lower merges more pieces into fewer, simpler shapes (0 to 100)',
        description: 'Tooltip for the detail of a traced image',
        id: 'paint.imageTrace.detailTitle'
    },
    smoothness: {
        defaultMessage: 'Smoothness',
        description: 'Label for how smooth the outlines of a traced image are',
        id: 'paint.imageTrace.smoothness'
    },
    smoothnessTitle: {
        defaultMessage: 'Lower keeps sharp corners, higher rounds them off (0 to 100)',
        description: 'Tooltip for the smoothness of a traced image',
        id: 'paint.imageTrace.smoothnessTitle'
    },
    resolution: {
        defaultMessage: 'Resolution',
        description: 'Label for how many pixels across an image is traced at',
        id: 'paint.imageTrace.resolution'
    },
    resolutionTitle: {
        defaultMessage: 'Pixels across the image is traced at, 128 to 1024. Higher keeps finer details but is slower.',
        description: 'Tooltip for the resolution an image is traced at',
        id: 'paint.imageTrace.resolutionTitle'
    },
    removeBackground: {
        defaultMessage: 'No Background',
        description: 'Label for the button that leaves out the background color around a traced image',
        id: 'paint.imageTrace.removeBackground'
    },
    cancel: {
        defaultMessage: 'Cancel',
        description: 'Label for the button that stops tracing and keeps the image (Escape)',
        id: 'paint.imageTrace.cancel'
    },
    apply: {
        defaultMessage: 'Apply',
        description: 'Label for the button that replaces the image with the traced shapes (Enter)',
        id: 'paint.imageTrace.apply'
    },
    palette: {
        defaultMessage: 'Colors used',
        description: 'Label for the colors the traced shapes use',
        id: 'paint.imageTrace.palette'
    }
});

const ImageTraceBarComponent = props => {
    const intl = useIntl();
    const renderNumber = (key, label, title, min, max) => (
        <Label text={intl.formatMessage(label)}>
            <div className="vetch-field-row">
                <LiveInput
                    range
                    small
                    max={max}
                    min={min}
                    title={intl.formatMessage(title)}
                    type="number"
                    value={props.trace[key]}
                    onSubmit={value => props.onChangeOptions({[key]: value})}
                />
            </div>
        </Label>
    );
    return (
        <div className="vetch-trace-bar">
            <div className={classNames(styles.modeTools, 'vetch-trace-settings')}>
                <InputGroup className={classNames(styles.modDashedBorder, styles.modLabeledIconHeight)}>
                    {renderNumber('colors', messages.colors, messages.colorsTitle, 2, 100)}
                    {renderNumber('detail', messages.detail, messages.detailTitle, 0, 100)}
                    {renderNumber('smoothness', messages.smoothness, messages.smoothnessTitle, 0, 100)}
                    {renderNumber('resolution', messages.resolution, messages.resolutionTitle, 128, 1024)}
                </InputGroup>
                <InputGroup className={classNames(styles.modDashedBorder, styles.modLabeledIconHeight)}>
                    <LabeledIconButton
                        highlighted={props.trace.removeBackground}
                        hideLabel={hideLabel(intl.locale)}
                        imgSrc={removeBackgroundIcon}
                        title={intl.formatMessage(messages.removeBackground)}
                        onClick={() => props.onChangeOptions({removeBackground: !props.trace.removeBackground})}
                    />
                </InputGroup>
                <InputGroup className={styles.modLabeledIconHeight}>
                    <LabeledIconButton
                        hideLabel={hideLabel(intl.locale)}
                        imgSrc={cancelIcon}
                        shortcut="Esc"
                        title={intl.formatMessage(messages.cancel)}
                        onClick={cancelImageTrace}
                    />
                    <LabeledIconButton
                        hideLabel={hideLabel(intl.locale)}
                        imgSrc={applyIcon}
                        shortcut="↵"
                        title={intl.formatMessage(messages.apply)}
                        onClick={applyImageTrace}
                    />
                </InputGroup>
            </div>
            <div className="vetch-trace-palette">
                <span className={labelStyles.inputLabel}>{intl.formatMessage(messages.palette)}</span>
                <div className="vetch-trace-swatches">
                    {props.trace.palette.map((hex, i) => (
                        <span
                            className="vetch-trace-swatch"
                            key={`${i}${hex}`}
                            style={{backgroundColor: hex}}
                            title={hex}
                        />
                    ))}
                </div>
            </div>
        </div>
    );
};

ImageTraceBarComponent.propTypes = {
    onChangeOptions: PropTypes.func.isRequired,
    trace: PropTypes.shape({
        colors: PropTypes.number,
        detail: PropTypes.number,
        palette: PropTypes.arrayOf(PropTypes.string),
        removeBackground: PropTypes.bool,
        resolution: PropTypes.number,
        smoothness: PropTypes.number
    }).isRequired
};

/** The bar, while an image is being traced. */
const ImageTraceBar = ({active, ...props}) => (active ? <ImageTraceBarComponent {...props} /> : null);

ImageTraceBar.propTypes = {
    active: PropTypes.bool
};

const mapStateToProps = state => ({
    active: state.scratchPaint.imageTrace.active,
    trace: state.scratchPaint.imageTrace
});
const mapDispatchToProps = dispatch => ({
    onChangeOptions: options => {
        dispatch(changeImageTraceOptions(options));
    }
});

export default connect(
    mapStateToProps,
    mapDispatchToProps
)(ImageTraceBar);

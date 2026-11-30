import * as MUI from "@mui/material";
import { styled } from "@mui/material/styles";
import * as React from "react";
import { Download, Info } from "react-feather";

import { downloadUrl } from "@/shared";

import { useContext } from "../context";
import { domDataUrlDownload } from "../domain/dom";

/**
 * The underlying DOM element which is rendered by this component.
 */
const Root = styled("div", {
  name: "SwissMaps-Generator-Export",
  slot: "root",
})(({ theme }) => ({
  position: "sticky",
  bottom: 40,
  marginBottom: theme.spacing(5),
  justifyContent: "flex-end",

  display: "flex",
  flexWrap: "nowrap",
  gap: "24px",
  zIndex: theme.zIndex.tooltip,
}));

interface Props extends React.ComponentPropsWithoutRef<typeof Root> {
  deckRef: any;
}

function Export(props: Props) {
  const { deckRef, ...rest } = props;

  const { state } = useContext();

  function exportCanvas() {
    const deck = deckRef.current?.deck;

    deck.redraw(true);
    const canvas = deck.canvas as HTMLCanvasElement;
    const dataURL = canvas.toDataURL();
    // const dataURL = canvas.toDataURL("image/jpeg", 1.0);
    domDataUrlDownload(dataURL, `swiss-map-${Date.now()}.png`);
  }

  return (
    <Root {...rest}>
      <MUI.Button
        component="a"
        download
        size="large"
        variant="contained"
        color="primary"
        href={downloadUrl({ ...state.options, format: "topojson" }, "v0")}
        startIcon={<Download />}
      >
        TopoJSON
      </MUI.Button>

      <MUI.Tooltip
        arrow
        title={
          state.options.projection === "wgs84"
            ? "SVG needs flat x/y coordinates, so SVG maps are always projected to Swiss oblique Mercator / Cartesian."
            : ""
        }
      >
        <MUI.Button
          size="large"
          variant="contained"
          color="primary"
          href={downloadUrl({ ...state.options, format: "svg" }, "v0")}
          startIcon={<Download />}
          endIcon={
            state.options.projection === "wgs84" ? (
              <Info size={16} aria-hidden />
            ) : undefined
          }
        >
          SVG
        </MUI.Button>
      </MUI.Tooltip>

      <MUI.Button
        size="large"
        variant="contained"
        color="primary"
        startIcon={<Download />}
        onClick={exportCanvas}
      >
        PNG
      </MUI.Button>
    </Root>
  );
}

export default Export;

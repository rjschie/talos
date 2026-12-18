import type { ColorValue } from "react-native";
import Svg, { Path } from "react-native-svg";
import { withUniwind } from "uniwind";

const ThemedPath = withUniwind(Path);

export function T3Wordmark(props: {
  readonly height: number;
  readonly color?: ColorValue;
  readonly colorClassName?: string;
}) {
  return (
    <Svg
      accessibilityLabel="Talos"
      height={props.height}
      width={props.height}
      viewBox="20 20 88 88"
    >
      <ThemedPath
        d="M24 61V59C24 37 41 20 64 20C87 20 104 37 104 59V61L72 52V79L64 86L56 79V52ZM24 71L46 77V108L24 92ZM104 71L82 77V108L104 92Z"
        color={props.color}
        colorClassName={props.colorClassName}
        fill="currentColor"
      />
    </Svg>
  );
}

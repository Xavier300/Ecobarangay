import { Image, type ImageStyle } from "react-native";

export function BrandLogo({ size = 32, style }: { size?: number; style?: ImageStyle }) {
  return (
    <Image
      // Metro resolves bundled images through a static require.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      source={require("../../assets/images/ecobarangay-logo.png")}
      accessibilityLabel="EcoBarangay recycling logo"
      style={[{ width: size, height: size }, style]}
      resizeMode="contain"
    />
  );
}

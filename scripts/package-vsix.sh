#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="$(node -p "require('$ROOT/package.json').version")"
STAGE="$ROOT/dist/extension"
VSIX="$ROOT/Rust-GHAC-$VERSION.vsix"

rm -rf "$ROOT/dist"
mkdir -p "$STAGE"
cp -R "$ROOT/src" "$ROOT/syntaxes" "$ROOT/icons" "$STAGE/"
cp \
  "$ROOT/extension.js" \
  "$ROOT/package.json" \
  "$ROOT/language-configuration.json" \
  "$ROOT/README.md" \
  "$ROOT/CHANGELOG.md" \
  "$ROOT/NOTICE" \
  "$STAGE/"
cp "$ROOT/LICENSE" "$STAGE/LICENSE.txt"

cat > "$ROOT/dist/[Content_Types].xml" <<'XML'
<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="vsixmanifest" ContentType="text/xml"/>
  <Default Extension="json" ContentType="application/json"/>
  <Default Extension="js" ContentType="application/javascript"/>
  <Default Extension="md" ContentType="text/markdown"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="txt" ContentType="text/plain"/>
</Types>
XML

cat > "$ROOT/dist/extension.vsixmanifest" <<XML
<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="rust-ghac" Version="$VERSION" Publisher="ruru" />
    <DisplayName>Rust-GHAC</DisplayName>
    <Description xml:space="preserve">Rust Grammar Highlighting And Completion — comprehensive Rust completion, snippets, hover, signature help and semantic highlighting for rust-analyzer users.</Description>
    <Tags>rust,completion,autocomplete,snippets,syntax,highlighting,rust-analyzer</Tags>
    <Categories>Programming Languages,Snippets</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="^1.80.0" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="workspace" />
      <Property Id="Microsoft.VisualStudio.Services.Branding.Color" Value="#b7410e" />
      <Property Id="Microsoft.VisualStudio.Services.Branding.Theme" Value="dark" />
    </Properties>
    <Icon>extension/icons/icon.png</Icon>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code" Version="[1.80.0,)" />
  </Installation>
  <Dependencies />
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Changelog" Path="extension/CHANGELOG.md" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE.txt" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/icons/icon.png" Addressable="true" />
  </Assets>
</PackageManifest>
XML

rm -f "$VSIX"
(
  cd "$ROOT/dist"
  zip -q -r "$VSIX" "[Content_Types].xml" extension.vsixmanifest extension
)

echo "Built: $VSIX"
unzip -l "$VSIX" | tail -n 12

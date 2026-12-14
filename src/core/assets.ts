import type { AssetInfo, NetworkId, NetworkName } from "./types.js";

/**
 * Dollar assets Orbit knows how to price and label. Limits are always keyed by
 * contract id, so this registry is for display and input conversion only.
 */
export const ASSETS: Record<NetworkName, AssetInfo[]> = {
  testnet: [
    {
      code: "USDC",
      name: "USD Coin",
      contract: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
      issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
      decimals: 7,
      network: "testnet",
      tone: "blue",
    },
    {
      code: "EURC",
      name: "Euro Coin",
      contract: "CCUUDM434BMZMYWYDITHFXHDMIVTGGD6T2I5UKNX5BSLXLW7HVR4MCGZ",
      issuer: "GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO",
      decimals: 7,
      network: "testnet",
      tone: "violet",
    },
  ],
  pubnet: [
    {
      code: "USDC",
      name: "USD Coin",
      contract: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75",
      issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
      decimals: 7,
      network: "pubnet",
      tone: "blue",
    },
    {
      code: "EURC",
      name: "Euro Coin",
      contract: "CDTKPWPLOURQA2SGTKTUQOWRCBZEORB4BWBOMJ3D3ZTQQSGE5F6JBQLV",
      issuer: "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2",
      decimals: 7,
      network: "pubnet",
      tone: "violet",
    },
  ],
};

export const NETWORK_IDS: Record<NetworkName, NetworkId> = {
  testnet: "stellar:testnet",
  pubnet: "stellar:pubnet",
};

export function assetsFor(network: NetworkName): AssetInfo[] {
  return ASSETS[network];
}

export function findAsset(network: NetworkName, contract: string): AssetInfo | undefined {
  return ASSETS[network].find((asset) => asset.contract === contract);
}

export function findAssetByCode(network: NetworkName, code: string): AssetInfo | undefined {
  return ASSETS[network].find((asset) => asset.code.toUpperCase() === code.toUpperCase());
}

export function assetFromContract(network: NetworkName, contract: string): AssetInfo {
  return (
    findAsset(network, contract) ?? {
      code: shortAssetCode(contract),
      name: "Unknown SEP-41 asset",
      contract,
      decimals: 7,
      network,
      tone: "slate",
    }
  );
}

export function shortAssetCode(contract: string): string {
  return contract.length > 9 ? `${contract.slice(0, 4)}…${contract.slice(-4)}` : contract;
}

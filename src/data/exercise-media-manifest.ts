/**
 * exercise-media-manifest.ts — метаданные ассетов из assets-src/exercise-media/manifest.json.
 * Сгенерировано scripts/build-exercise-media-data.mjs; проверка — scripts/sync-exercise-media.mjs --check.
 * Внешних URL здесь нет (sourceUrl остаётся только в manifest.json).
 */
export type ExerciseMediaKind = 'namnq' | 'motion' | 'librefit' | 'poster';
export interface ExerciseMediaAssetMetadata {
  bytes: number;
  sha256: string;
  kind: ExerciseMediaKind;
  bundle: boolean;
  attribution: string;
  license: string;
  width?: number;
  height?: number;
  durationSec?: number;
  frames?: number;
}
export const EXERCISE_MEDIA_PUBLIC_BASE = '/exercise-media';
export const EXERCISE_MEDIA_ASSET_METADATA: Record<string, ExerciseMediaAssetMetadata> = {
  'librefit/Alternating_Renegade_Row/0.webp': {
    bytes: 12292,
    sha256: '5bc516ed9b5a9c6ddac14bf24a71d4ca979a91008647f775f3f815ccf9e8c7d0',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 568,
  },
  'librefit/Alternating_Renegade_Row/1.webp': {
    bytes: 12096,
    sha256: '9293a9c049ca06c2ea9bbd96bd790d579427b077714bd1780c2d162783abbd91',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 568,
  },
  'librefit/Atlas_Stone_Trainer/0.webp': {
    bytes: 11020,
    sha256: 'e8da8bb4965aba0e28604ec1e78bdcf21ffc77d33d64ed64d340886c051201f3',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Atlas_Stone_Trainer/1.webp': {
    bytes: 13634,
    sha256: '64b80caadccd743afa3a8f086f86ba2c342e6807c789754f2acd27271d9457fa',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Atlas_Stones/0.webp': {
    bytes: 14582,
    sha256: '497fcf76956dbd020bcd328849f66c6b998e33df6c8d4d37b91ee4e40659ec50',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Atlas_Stones/1.webp': {
    bytes: 11256,
    sha256: '5efce7607d234262b9a58ab0935b396037d1f8d3bedf9c504fd1cc827fdf2028',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Axle_Deadlift/0.webp': {
    bytes: 10860,
    sha256: '4ae9a81e6b17a8dc2251c3f833bb157ebbf883336b81e6dfc89434a1f6bc7ab0',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Axle_Deadlift/1.webp': {
    bytes: 14864,
    sha256: '9187d3aeebd1503b87a560cd6a1dc3c67063a38633b81dab8e06c216b8051699',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Backward_Drag/0.webp': {
    bytes: 7594,
    sha256: '7c32a039bf5f748d8d378716a642edac65a7a600c9ead2a3fa13fca8ccee7859',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Backward_Drag/1.webp': {
    bytes: 12198,
    sha256: 'f429ca3dca9443d70d0c6d7090d364a5b46c578b5dd7c9941c22633b55ef5f81',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Band_Pull_Apart/0.webp': {
    bytes: 11348,
    sha256: '064aa722d77dd656f051710693f66b7a80e5a796f55a2b13119f8f07de72da66',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Band_Pull_Apart/1.webp': {
    bytes: 10956,
    sha256: '7340190861efca61335c3331cbd5baef70a938e63eb90aff2d001d50f7ee82df',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Barbell_Squat/0.webp': {
    bytes: 14092,
    sha256: '11f99907e45debd8002d83eba8c60e7686b38215f8fdfb57a36ea60e8889eb5e',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Barbell_Squat/1.webp': {
    bytes: 13362,
    sha256: 'dc1f9484d2a4334be7b1bb4b7245980a125c672fb47115676aa43b6afaacb57b',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Bear_Crawl_Sled_Drags/0.webp': {
    bytes: 8792,
    sha256: '6af239a26006c290f7e7a46b58c19cd41789d31be5dfce8e89bab3450517a535',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Bear_Crawl_Sled_Drags/1.webp': {
    bytes: 10980,
    sha256: '29b272b7365ccc8e43e395e8325502d7821632dc94198336c221424da9e5b70a',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Box_Jump_Multiple_Response/0.webp': {
    bytes: 18628,
    sha256: '8533b8dec8cd597e12abf5169b57ba34601865be242b68af7b0a630b45710706',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 1272,
  },
  'librefit/Box_Jump_Multiple_Response/1.webp': {
    bytes: 23946,
    sha256: 'ca48205c470a5464594c54797fabaa1ef7866e6b41d908b37210de78ed810a5b',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 1272,
  },
  'librefit/Car_Deadlift/0.webp': {
    bytes: 12334,
    sha256: 'a3ef4cc0aa005a0ef74d432dc821ffc7463c65ad2247209dcea076a85e1380ec',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Car_Deadlift/1.webp': {
    bytes: 10838,
    sha256: '89376dacd0f53777ae2175c7a5ec5f49c0819fb816ffa0f80e9a95f509306176',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Circus_Bell/0.webp': {
    bytes: 11426,
    sha256: 'd59b8050215ed2247552c4f97283590ac55679876110392dc53965a6cf8f596d',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Circus_Bell/1.webp': {
    bytes: 12240,
    sha256: 'af4c11978d38d0367c1a80314c98a6a2b86a0892ed76ce329fbecac091f2d921',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Clean/0.webp': {
    bytes: 13850,
    sha256: '9e6fc9ed615c2fb8152582045f472b3987e1c6feaecee4a87f2cd07f8992fdee',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Clean/1.webp': {
    bytes: 13166,
    sha256: '94313ae7fab108c94884b41ba15c3e72b85a2675bae42a108e2b45292e1b6d25',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Clean_Deadlift/0.webp': {
    bytes: 13268,
    sha256: '1ef88137814f633870fc87912677dbd06d261d33ab2bce404b2175caf554a8da',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Clean_Deadlift/1.webp': {
    bytes: 14156,
    sha256: 'efba0fc95d775c2fe91130ccc393444572128c260aeb4f472eed618440a41579',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Clean_Pull/0.webp': {
    bytes: 13550,
    sha256: '338a0958e87878d13ae8bc49ccca122e36a09e397f163abbdc11596754d6beb2',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Clean_Pull/1.webp': {
    bytes: 12252,
    sha256: 'a4b17d6fc4ca730ad1000eb40029c42a7c381b9fb1058b44464200643fa05ddc',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Clean_and_Jerk/0.webp': {
    bytes: 12262,
    sha256: '6a527852296faf94f819bdfefc2197a49070f9f87214b2c274e7eedef5e0449f',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Clean_and_Jerk/1.webp': {
    bytes: 11644,
    sha256: '568e67aa4f8c824435a9fc89ed0810591e9a90d58b93f91eedf2a7114cb4316b',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Clean_from_Blocks/0.webp': {
    bytes: 11244,
    sha256: '921c4ca2da9c54d396a369e86902aa19bef7cbf5982babd038f36b4860367e8e',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Clean_from_Blocks/1.webp': {
    bytes: 10370,
    sha256: 'dc481aaaa982d86e5838c7c47867aab437775a22e966768a61b8b39cc53c4ac8',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Conans_Wheel/0.webp': {
    bytes: 11710,
    sha256: '054c5641ca615f59401327e4ac041622acb78a0b26314e4b51f725b4b592aad4',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Conans_Wheel/1.webp': {
    bytes: 13040,
    sha256: 'df24d3014b0d475e185c090612cb60ad74f2ac65c36d5f530d564f7cf20342f9',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Deficit_Deadlift/0.webp': {
    bytes: 10718,
    sha256: 'e8abe8c42c92a4e06bb130f5b31a5c2b0f56639f260c9df76848a8b9df9ce4eb',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Deficit_Deadlift/1.webp': {
    bytes: 13708,
    sha256: '24bbad3bbd6d4263c51a0e0205c0dec1f26b4ba464b6f68c57ec1dbbfedaa9de',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Dumbbell_Step_Ups/0.webp': {
    bytes: 6462,
    sha256: '8d62cf38df5f1d8c733774d349a28e9f95b4854ddf609449af6a3f3b9e138bb2',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Dumbbell_Step_Ups/1.webp': {
    bytes: 8086,
    sha256: '337127b5c8c6072b63a1e1346f5a2782e3a71dd44424e884f153ea4e3e5e66af',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Farmers_Walk/0.webp': {
    bytes: 6884,
    sha256: 'a3593cfc20505b0aa9d7f3b178725e38d335695420c5b74b1eada901b88bca97',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Farmers_Walk/1.webp': {
    bytes: 10568,
    sha256: '7a2047a5eb3c16dbbfc334e5b5a78a733155acba1ed68c616f98d2dad01035c0',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Front_Barbell_Squat/0.webp': {
    bytes: 10090,
    sha256: '0b86c147daa7be39a1217f76cd1de146734b92c8104017492b942805f6eb8e4e',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Front_Barbell_Squat/1.webp': {
    bytes: 10102,
    sha256: '1a06815edb8583de4bdbdadd58a0e6c1792ff63a10e073a89982d0dd150d43f1',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Front_Squat_Clean_Grip/0.webp': {
    bytes: 13564,
    sha256: 'c661625ae02948ab6444b7ff4c1a0435ac3de1c77fdbe6b0eb9423b4696ddb07',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Front_Squat_Clean_Grip/1.webp': {
    bytes: 12578,
    sha256: '22fb84823c2f7efeb7655f3e470c1919f154fbd600a5cabef1a848e186cb974a',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Hang_Clean/0.webp': {
    bytes: 13796,
    sha256: '095bf2521c6d1ccccd65780032a9a8608a7340f13c399c71a1f37163343cbb7f',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Hang_Clean/1.webp': {
    bytes: 13228,
    sha256: '2b918155510cfc1d47f61f7218b9e2d23a89c4b68651fcd417b50428a1e6ff02',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Hang_Snatch/0.webp': {
    bytes: 12658,
    sha256: 'c9ce8f6b7d39bf620e6ecd08ecbe56039e21531a337e6000166a6e54c62c0e14',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Hang_Snatch/1.webp': {
    bytes: 13028,
    sha256: '1114fafa0f02465588b7c711a5764014988575b689b480a5f71e5cec0215c8c4',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Hanging_Leg_Raise/0.webp': {
    bytes: 117214,
    sha256: '1fdc58ba88920e40f89471a65ba0aefbfbdedf53c4c9c8f654ba97bcd4493c29',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 1376,
    height: 768,
  },
  'librefit/Hanging_Leg_Raise/1.webp': {
    bytes: 174816,
    sha256: 'ec349e76f263b91696ff836c13a34399fb798228d79197051e9a66a0dd79a598',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 1376,
    height: 768,
  },
  'librefit/Jerk_Dip_Squat/0.webp': {
    bytes: 12626,
    sha256: '296474a9f4de24d9b9102af24803213770bed6341da89a4640113249597c4ce8',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Jerk_Dip_Squat/1.webp': {
    bytes: 11624,
    sha256: '1917f1c1d0e2079af8fc8cea88ea74365cc0031e535cb5fd95f766d28a9c1284',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Keg_Load/0.webp': {
    bytes: 7428,
    sha256: '4fc1b1e05df596b095406f7d07c85180fc5a4ca88b9263b5e2efba234ebca993',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Keg_Load/1.webp': {
    bytes: 10144,
    sha256: 'a5e246f1c72ea3f0b7726cde122eee1f45a29fce0b8ac943792d60183c382fa3',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Landmine_Linear_Jammer/0.webp': {
    bytes: 16466,
    sha256: '1e677f4c9f58666d00f2a843527d466ad8a996efd50b8c057383299ddb37d839',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 640,
    height: 968,
  },
  'librefit/Landmine_Linear_Jammer/1.webp': {
    bytes: 17684,
    sha256: '7765f84bf3ee89661ca379d5a6acb905656e48338ca1b8a9ece3946084f2b5da',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 640,
    height: 968,
  },
  'librefit/Log_Lift/0.webp': {
    bytes: 8790,
    sha256: 'dcd2e0b58dbb35ae4797a2939e18b7ac637d2673670bf43fc31ba4c21f513ff1',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Log_Lift/1.webp': {
    bytes: 9878,
    sha256: '140e40b99a9035260b3ff3357a456c859b9a46d387b68f8cbdbc2fd341fcecd7',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Machine_Shoulder_Military_Press/0.webp': {
    bytes: 22770,
    sha256: 'c57c11536fe67fa27dd0865bc557c02db28fea27cf20d987e2777e7f48fecf58',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Machine_Shoulder_Military_Press/1.webp': {
    bytes: 22110,
    sha256: 'a583beb13e6717b9d7a9a40a00cad551d155ac4370bc24a51f53a2c445febf5f',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Muscle_Snatch/0.webp': {
    bytes: 12652,
    sha256: '0c42392ffa0bdb724d8d00e2c6c20c098ba9c445293abf7b2eb00d8e171dcad9',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Muscle_Snatch/1.webp': {
    bytes: 11604,
    sha256: '2410fa5f251652494d5b7c0d2e4e830dab1a019b319a9a1e746857e2285e5814',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/One-Arm_Kettlebell_Swings/0.webp': {
    bytes: 9594,
    sha256: 'f22d341e7a9373591e65ba8e65a07d0ef1551ad1f48e8e04a986dc57ff02c0c9',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 568,
  },
  'librefit/One-Arm_Kettlebell_Swings/1.webp': {
    bytes: 10160,
    sha256: '0af890a893149743f138f7ca01848bbe3850b6382ad58f8cb79b5e410f37610f',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 568,
  },
  'librefit/Overhead_Squat/0.webp': {
    bytes: 11210,
    sha256: '32be713762963c30e7c87e72d2039c2e401d36d33395fba4021533d77f0cad21',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Overhead_Squat/1.webp': {
    bytes: 11116,
    sha256: '26ddc201020e284c4e16570743dab121bac4f9189a796ad50d6dd793e494dc68',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Pin_Presses/0.webp': {
    bytes: 12408,
    sha256: 'c6790a93e95b5cd95a31bf9506634283a7e98837b3296da820e7dc1c1433967a',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Pin_Presses/1.webp': {
    bytes: 14010,
    sha256: '9f6ba383f32c9d6830bb613e85958a5d618ef9b11e159a836d1b68d846fd9a71',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Plank/0.webp': {
    bytes: 9432,
    sha256: 'd6502d744f36ddc4ae412d942f30783aa390401fc72332f819665cd071437dce',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Plank/1.webp': {
    bytes: 11010,
    sha256: 'dd09e4a28e9fb765a90fda172ad3fd71de12397f217ec2f5429c271c1ecfaed4',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Plate_Pinch/0.webp': {
    bytes: 10290,
    sha256: 'fd8a3cdde0ab7cc144300a1cdd4031d4297f2c4dec5c1a507c71fe20521591cd',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Plate_Pinch/1.webp': {
    bytes: 8176,
    sha256: 'edc9de4413458eae5a518b33d543300a36b656a51ce4deff9447b0c45e32e9d7',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Power_Clean/0.webp': {
    bytes: 11410,
    sha256: '425c31aa05e4ba0dc65624e3067863348515849a8397257fa53bd20dc0ad84eb',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Power_Clean/1.webp': {
    bytes: 13046,
    sha256: 'bb7ef37886c5822a90788438deac1ff809a62297da47423349fb3b68fe6db85b',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Power_Jerk/0.webp': {
    bytes: 10660,
    sha256: '708d7cf0895aaaaa68f7ebf9032c7331b76218acf213f03e89ae6027c0d74cf4',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Power_Jerk/1.webp': {
    bytes: 9642,
    sha256: '7081cadeef61833ee99623400faef1715b0acaf169e205126159c28259b720a7',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Power_Snatch/0.webp': {
    bytes: 11200,
    sha256: 'f37e69e497fa17c9a25b1962914c79dd0456cd090c4e74c8e59f25dabce604af',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Power_Snatch/1.webp': {
    bytes: 12208,
    sha256: 'fad5d924302d9ed51defade0e258c2a60e5702344cfdde1f7109b72bfc717470',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Prowler_Sprint/0.webp': {
    bytes: 6854,
    sha256: '942887674bb8a76dd63d31f2cfb55e9da545a4f3efecf2628019e728009d5c68',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Prowler_Sprint/1.webp': {
    bytes: 5690,
    sha256: '1c8a8a230bf0291c71977141561333f592f7d0129b7275b1980f9a2fb20a8456',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Push_Press/0.webp': {
    bytes: 11888,
    sha256: 'b7ec1e5c9c42d972c6a41af9c43fa5383874a83846a2f9f88793d52d52f583cb',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Push_Press/1.webp': {
    bytes: 11826,
    sha256: '1da9e9d93e5657fc7273c3915c9229dc25fe79a97da88473fc90a6b0af3851f6',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Push_Press_-_Behind_the_Neck/0.webp': {
    bytes: 11054,
    sha256: '2bef311d93c0e1528e6a72d4c2e6e9ba2f5c5e4e7add5360791d57c4461b3a98',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Push_Press_-_Behind_the_Neck/1.webp': {
    bytes: 11486,
    sha256: '943a72410b06c657e781231e4bf81322d8314e2d01dc50eed2c82cc750d1894c',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Rickshaw_Carry/0.webp': {
    bytes: 9656,
    sha256: 'eb6827fb58b9b3459632d61038570908c6d97b8211a3570898d7f2fb478190d4',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Rickshaw_Carry/1.webp': {
    bytes: 11786,
    sha256: '7156262f9458da0ea562b85099745a66d46760d90344e6c5a9de1ec33cba2b36',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Romanian_Deadlift/0.webp': {
    bytes: 11382,
    sha256: 'f35a6c7f8be84f7d019ed0ece0286144773092fccb4f5744301bff2efbfa1cc0',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Romanian_Deadlift/1.webp': {
    bytes: 12190,
    sha256: '961919af32968b25b2ce263340070c5b3ff5242b83520c593f0b6013e93e998e',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Rope_Climb/0.webp': {
    bytes: 10372,
    sha256: 'aea2b6f4f251a16c5791efcc82f25af6ce0d4b76a743ccf55e95d4c7a490b96e',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Rope_Climb/1.webp': {
    bytes: 8722,
    sha256: 'bd293e2737551c45e8818e782957ef1759996769b9f3c98f4f4288fd17beed5d',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Sandbag_Load/0.webp': {
    bytes: 10492,
    sha256: '38d5884c93b5099fe6467946987226b1d2bb4de3dfa12f428d1bc9d298940a3b',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Sandbag_Load/1.webp': {
    bytes: 10794,
    sha256: '958894383738a44a54106cbb476ae28f1672128c4ae83a9dd3c5f28efd731d78',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Scapular_Pull-Up/0.webp': {
    bytes: 118522,
    sha256: '84d30afc6d48fa45f6310abfdd8f5e81cc5f5123811418387fe66347a4824613',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 1376,
    height: 768,
  },
  'librefit/Scapular_Pull-Up/1.webp': {
    bytes: 142382,
    sha256: '0bbbefa0e9005f56c97c872da45febd5d501052d273514a25733e59143c1d54b',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 1376,
    height: 768,
  },
  'librefit/Seated_Barbell_Military_Press/0.webp': {
    bytes: 9630,
    sha256: '45e1d3f156e0864e2c91be5f46a7c80c68ce692dcfc22ab62383f3cefe65f8d3',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Seated_Barbell_Military_Press/1.webp': {
    bytes: 10310,
    sha256: 'f7515fa4219bb8125459d66f2fe95a1d8ab5a968c0105103b912ffde3d0be385',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Seated_One-arm_Cable_Pulley_Rows/0.webp': {
    bytes: 13168,
    sha256: 'd3da2078a3c2840a8db9fc707ee158e083a22f6fc7be5514587a709fa90be139',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Seated_One-arm_Cable_Pulley_Rows/1.webp': {
    bytes: 13556,
    sha256: '744420298ea53df38816c6ffaa937ce819c58f0b6a03e6c296c4a8edb058c290',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Sled_Drag_-_Harness/0.webp': {
    bytes: 6710,
    sha256: 'e87df459888b31e1ce3065b40c15e68c757c2a25f825798e415bd1d08222a6d0',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Sled_Drag_-_Harness/1.webp': {
    bytes: 10702,
    sha256: '6b13290afb9f83cd2fa6d919b1cb9b335ee74b1f2440a561fa1fcb6780e74e02',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Sled_Push/0.webp': {
    bytes: 9488,
    sha256: '8f882f9a43b86fed6fcd77eee121ea56e1e8690e30973f543db42f3cb89f0f09',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Sled_Push/1.webp': {
    bytes: 13192,
    sha256: 'b61434936bb69a105b8516abf8b9a4c3e0f9849fc66bc045926dff590355ddd1',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Snatch/0.webp': {
    bytes: 11032,
    sha256: 'f5ef4759641b06a9df953be174a739af9e071dc1474003a19a53aa3bb33b278b',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Snatch/1.webp': {
    bytes: 11452,
    sha256: 'b04e69b76ba79e2bba47443c2f55eeecc05d72fe1843e4f6fd7a7689b8718358',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Snatch_Balance/0.webp': {
    bytes: 13186,
    sha256: '2a44c6e18abeb10152d4cbb1870a2352fd909851b70ea09021d8c066fc74f276',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Snatch_Balance/1.webp': {
    bytes: 11588,
    sha256: '465eab9816bc8d38ad60df406abf2aa242007c7907fd3730668b4e0a18836cbd',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Snatch_Deadlift/0.webp': {
    bytes: 14096,
    sha256: '96506e304fadaa052bf03608729998fbf3c747be84d4f60d3c997c58073b2e8b',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Snatch_Deadlift/1.webp': {
    bytes: 13638,
    sha256: '115a96268f8dd4d129e9f491693ffd1c4bf97264713bfc51a83c122cd13d633b',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Snatch_Pull/0.webp': {
    bytes: 13608,
    sha256: '61206292965f9ddfdeba15b9ae8fbfb4acd8e4ebda1810b2e31e50ef27cab2e2',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Snatch_Pull/1.webp': {
    bytes: 15414,
    sha256: '1defcfbc48799a4a4123b44c7274bfc0c4bc766a860e50338bf1ba7111a3c8a0',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Snatch_from_Blocks/0.webp': {
    bytes: 12188,
    sha256: '9497fdd65061715da9e2c9f0f24c692809940c761a79b27184f946258f472421',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Snatch_from_Blocks/1.webp': {
    bytes: 11620,
    sha256: 'f11f29445d1d8aaf9d88babff5cedff034a63e4d194360e13f04926a38a9fc86',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Split_Jerk/0.webp': {
    bytes: 11928,
    sha256: '0e62210a27de2ba0788052a65a906a851f5e1310713a98a8b62387f2ba2084cb',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Split_Jerk/1.webp': {
    bytes: 10420,
    sha256: 'ec186b7a3cd5704dcdf5c49b8875614ebeab1460f347da27aa314c7ed0f05349',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Split_Squat_with_Dumbbells/0.webp': {
    bytes: 20212,
    sha256: 'f7e18a47bb5f5189706f9a73f7bc920c0a8768085edfa71371ea8b9bf8e93266',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 1272,
  },
  'librefit/Split_Squat_with_Dumbbells/1.webp': {
    bytes: 19872,
    sha256: '509d5d93f38f8bb0407d8df11058aa4df516d57b5088f857797f0671b0d2e0ae',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 1272,
  },
  'librefit/Standing_Olympic_Plate_Hand_Squeeze/0.webp': {
    bytes: 9864,
    sha256: 'f2b9a25761a3c486f13b0cb4a6016d4dfb9606aa9d93f9d4234d691ea4b3493b',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Standing_Olympic_Plate_Hand_Squeeze/1.webp': {
    bytes: 10132,
    sha256: '2f1eda335927e953ac53c008e9bb3f470a90cd2bd2a2359ca9f0b96013bb942e',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Suitcase_Carry/0.webp': {
    bytes: 9712,
    sha256: '37ee0b3984a86aafa2a8739e073d014c9c51d6f0a5492c48e55397e5b688e63b',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 744,
    height: 496,
  },
  'librefit/Sumo_Deadlift/0.webp': {
    bytes: 14634,
    sha256: '9be1a66d81777b87c398246f59f158cc5b28c81b9f9d9d0141f0f169a1865b76',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Sumo_Deadlift/1.webp': {
    bytes: 15438,
    sha256: 'c16330a89800da9f8cc9afa2ec4f5a55d6327189ffc4e1e82997d3268d0f8313',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Tire_Flip/0.webp': {
    bytes: 17968,
    sha256: 'a4ae5905ada17b504121175fa8cdea6752230e53df28324569565e78c376a165',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Tire_Flip/1.webp': {
    bytes: 19042,
    sha256: 'c5a57eb0704443ea2c03756122b13cc2ec249a2c84e644705092195f362342cd',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Yoke_Walk/0.webp': {
    bytes: 11310,
    sha256: '33ca5a80eeb74348c1dd039d1344069f3d4bf0ba3b69de05c73fe87f392b8dca',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Yoke_Walk/1.webp': {
    bytes: 12162,
    sha256: 'db8fedda272dd33804b79de386f554c66b5d299e6b3ff18d40edab1ffa764e9f',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Zercher_Squats/0.webp': {
    bytes: 11286,
    sha256: '70bab46ecd23cc09e4a5618eaecccf1e05a050192cd9b004915bd702d3cf70fd',
    kind: 'librefit',
    bundle: true,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'librefit/Zercher_Squats/1.webp': {
    bytes: 10964,
    sha256: 'f6248a146522b9569456c89b2c8e703caf5fad18c464cfbb5d5cc5a63a127fdd',
    kind: 'librefit',
    bundle: false,
    license:
      'LibreFit README image declaration (AI-generated, provided without restriction / as is); code not copied; brand not used',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (README: images AI-generated, not subject to copyright, provided without restriction, as is)',
    width: 848,
    height: 560,
  },
  'motion/arm_over_arm.mp4': {
    bytes: 82080,
    sha256: '78a633efbda25a44c44c3f25dffeed951116d93cb654654f02a2c2f73a827460',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/atlas_stone_load.mp4': {
    bytes: 74291,
    sha256: '4c99c7df32ab29c986d805304dfff0dcb82f2a322e416f14d8d48dab9733efef',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/atlas_stone_over_bar.mp4': {
    bytes: 78020,
    sha256: '7df2182b6ba7420d9ead3250ac068daf104000c2f9e6e5042a147ca02ca8fedc',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/axle_deadlift.mp4': {
    bytes: 75065,
    sha256: '6f7c2626aaa2cefa3c6a266dc8c4a29bcac5cef03e2574c437797cb98242795a',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/axle_press.mp4': {
    bytes: 81088,
    sha256: 'b8ff4ae0297726881cc6cd120ad6ac41ef66678b40712605b634544eb1e2d61b',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/band_pull_apart_overhead.mp4': {
    bytes: 71351,
    sha256: 'e0a35817af5cc077193f3856195b0ba28e5eca6770e45ca8958ee111cfa7d87a',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/behind_neck_jerk.mp4': {
    bytes: 77938,
    sha256: 'f0b68f679884d0c347f1b27b7009eab43c3a590396dbf4d3bf4268aabc9f98d0',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/block_clean.mp4': {
    bytes: 73830,
    sha256: 'adc1a0609c16767092a042a5ab2bb66bbc3750db14c89582f6ba6125af899181',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/block_snatch.mp4': {
    bytes: 80301,
    sha256: 'a1af990062b496a10972489a4cb19bb1fa5320ef01f3292388c79f7f53eb65b8',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/box_jump.mp4': {
    bytes: 52228,
    sha256: '44dee44a94d50218fca8c1faf801f3ab97b3e467247ec9c6db07e4fdf4a3c790',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 318,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/car_deadlift_18.mp4': {
    bytes: 71297,
    sha256: 'c4b51d3aa1fe31ae586ffca2153099d475efa90f60fc2a4d2726136b4e02c1cd',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/car_deadlift_side.mp4': {
    bytes: 71297,
    sha256: 'c4b51d3aa1fe31ae586ffca2153099d475efa90f60fc2a4d2726136b4e02c1cd',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/circus_db_medley.mp4': {
    bytes: 70242,
    sha256: '12c198a3ff67344439512824bf6667969172800589423b3c38051c9eb88a8105',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/circus_db_press.mp4': {
    bytes: 70242,
    sha256: '12c198a3ff67344439512824bf6667969172800589423b3c38051c9eb88a8105',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/clean_and_jerk.mp4': {
    bytes: 79821,
    sha256: '9faa33fa78509589cc323c93ed64dab88daa56de3dd2ffa528d88fb8c74c5e85',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/clean_deadlift.mp4': {
    bytes: 83461,
    sha256: 'c909c7b3661e86c63227428d112f99569602f63f718a45f8a0ae1c3ea9f18e04',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/clean_high_pull.mp4': {
    bytes: 81807,
    sha256: 'a756d8db64adfe316180b1c8f69825e99c1ee14600991b744f68a3b87844b6d4',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/clean_pull.mp4': {
    bytes: 81807,
    sha256: 'a756d8db64adfe316180b1c8f69825e99c1ee14600991b744f68a3b87844b6d4',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/conan_wheel.mp4': {
    bytes: 74304,
    sha256: '0134030a3d82edee4bba122462461dac0a0749fbc6e74f89b3f5ed2721172908',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/dead_hang.mp4': {
    bytes: 68511,
    sha256: 'b810e476954e3dbac14ced31d89720490a0ccd8513a647911f75c917497923fd',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 852,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/deficit_clean.mp4': {
    bytes: 83461,
    sha256: 'c909c7b3661e86c63227428d112f99569602f63f718a45f8a0ae1c3ea9f18e04',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/deficit_pull.mp4': {
    bytes: 71932,
    sha256: '96f7c9e76b1dc4026794ce654c955c9981b51bbb2c6d23dc60859f402f2b5917',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/deficit_snatch.mp4': {
    bytes: 84244,
    sha256: '04d21a5d42af04871c67bc013fa451647ffa78ee960994f978c709396915865c',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/duck_walk.mp4': {
    bytes: 66003,
    sha256: 'a965705c29f06c3504048550de901c29ec0ea224299512178e91f753ba769864',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/farmer_hold.mp4': {
    bytes: 58233,
    sha256: 'fa27f8f3746555e9d2fb53d4a61ebd7dcefe63bc7110029837eb9a81c65e5622',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/fat_grip_hold.mp4': {
    bytes: 68642,
    sha256: 'e087212ac35aa568ad77b1f8db130519a409b359d793b491dfe7887f97a2fbd9',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/frame_carry.mp4': {
    bytes: 66657,
    sha256: '8fd8cf285afe082cc39fa51e789520c334e6ae5bb6ccc69368ff760181b4e5b5',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/front_rack_carry.mp4': {
    bytes: 84898,
    sha256: '514446d65bc69d69a93f2ae7ef44080657125167aa617d1f31da9cde9a6aadd9',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/front_squat_clean_grip.mp4': {
    bytes: 84898,
    sha256: '514446d65bc69d69a93f2ae7ef44080657125167aa617d1f31da9cde9a6aadd9',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/front_squat_pause.mp4': {
    bytes: 69153,
    sha256: 'daaa22b437f3c51ad13496b04e6b95991904fcd44c05b93cd9db763232c009a6',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/hang_clean.mp4': {
    bytes: 85396,
    sha256: '1a1602b3776cfacba0a1a79a762c5742867570b27a9ba0e2c6253d593bfeaee0',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/hang_snatch.mp4': {
    bytes: 82396,
    sha256: 'b174ac0c4a93167aa1ac2c6dc91c38fb2ca17807fa2d1d0ada5311e01f3899b3',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/hanging_leg_raise.mp4': {
    bytes: 68511,
    sha256: 'b810e476954e3dbac14ced31d89720490a0ccd8513a647911f75c917497923fd',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 852,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/high_hang_snatch.mp4': {
    bytes: 82396,
    sha256: 'b174ac0c4a93167aa1ac2c6dc91c38fb2ca17807fa2d1d0ada5311e01f3899b3',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/husafell_carry.mp4': {
    bytes: 40219,
    sha256: 'f7418958dee063a0bc9dea2c5ff675e4c659c0e0e7b152cfad73fed252ae836a',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 1 frame rendered by scripts/render-exercise-videos.mjs)',
    width: 714,
    height: 476,
    durationSec: 4,
    frames: 1,
  },
  'motion/jerk_dip.mp4': {
    bytes: 77348,
    sha256: '8c2ab18f8704de19c3bff43d448d73ec6283d2d1d258dba50204345fa7be0eea',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/jerk_recovery.mp4': {
    bytes: 77352,
    sha256: '697a9175c6510cc44eadc2798731aba87fafa2923609a70f169094cd0aa25007',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/keg_load.mp4': {
    bytes: 60283,
    sha256: 'bd9fba821d8b013847eb75a71665f856832883ff17a5310b26ecf9b26e03e5a2',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/keg_over_bar.mp4': {
    bytes: 60283,
    sha256: 'bd9fba821d8b013847eb75a71665f856832883ff17a5310b26ecf9b26e03e5a2',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/keg_toss.mp4': {
    bytes: 60283,
    sha256: 'bd9fba821d8b013847eb75a71665f856832883ff17a5310b26ecf9b26e03e5a2',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/kettlebell_swing.mp4': {
    bytes: 71941,
    sha256: 'acf75923c39b821a815f9d51e87aa027d3926cc996c69ac7fe1e8fb561b69247',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 710,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/landmine_press_standing.mp4': {
    bytes: 54015,
    sha256: 'abbb79ef667b26d1a5488aec6bb300c4c8197542fe7e2381110a8232d7d0c01c',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 314,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/log_press.mp4': {
    bytes: 63739,
    sha256: 'a02f541ec4e4f3decbb005d4b4d777495087834c3d2e502130a57958c6929213',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/low_block_clean.mp4': {
    bytes: 73830,
    sha256: 'adc1a0609c16767092a042a5ab2bb66bbc3750db14c89582f6ba6125af899181',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/muscle_clean.mp4': {
    bytes: 75299,
    sha256: '246b5c816950f43a97eee32c82a3cfec0558d2d6c8fd311ef29b9e0eb85f083b',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/muscle_snatch.mp4': {
    bytes: 82528,
    sha256: 'ec4df489f3ef3d6d93eb7ad4c90314d12dab4c2d7e318359935a2da0b02dc48d',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/natural_stone_shoulder.mp4': {
    bytes: 74291,
    sha256: '4c99c7df32ab29c986d805304dfff0dcb82f2a322e416f14d8d48dab9733efef',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/ohp_seated.mp4': {
    bytes: 68404,
    sha256: 'c4837a54ce01c6cfdb726d9c9e322dad6ce0d193841f299124a2fe2ad80fba79',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/overhead_carry.mp4': {
    bytes: 40219,
    sha256: 'f7418958dee063a0bc9dea2c5ff675e4c659c0e0e7b152cfad73fed252ae836a',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 1 frame rendered by scripts/render-exercise-videos.mjs)',
    width: 714,
    height: 476,
    durationSec: 4,
    frames: 1,
  },
  'motion/overhead_squat_v2.mp4': {
    bytes: 78554,
    sha256: '2c2a97e95129cba34c2c98aa3b5684590b12c2f0804ef5653eedc97d2cdd6b0a',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/pause_clean.mp4': {
    bytes: 84813,
    sha256: '9d26ed70bd3f5caacb89d9cc70152d610825cbce023f60b96c299796081948c4',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/pause_jerk.mp4': {
    bytes: 77352,
    sha256: '697a9175c6510cc44eadc2798731aba87fafa2923609a70f169094cd0aa25007',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/pause_pull.mp4': {
    bytes: 81807,
    sha256: 'a756d8db64adfe316180b1c8f69825e99c1ee14600991b744f68a3b87844b6d4',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/pause_snatch.mp4': {
    bytes: 74555,
    sha256: 'fd11625d3016eab36b324b20919e747aa916bff20f774f5648f8611da17b6ef1',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/pause_squat.mp4': {
    bytes: 78732,
    sha256: '2779d5416fb7b70521d085ac77c5c129b0374ca2b74fae41f61349875f132a92',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/pin_press.mp4': {
    bytes: 81135,
    sha256: 'ed4fd3fdb6fbc81b8cdd523b5273a61dd197cb929eaf22d881bb574518b159c4',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/plank.mp4': {
    bytes: 64719,
    sha256: '95407d59b7812adf8882de14e23300d090cac1e8bc7b5b9ef5936316098b4bc2',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/plank_walkout.mp4': {
    bytes: 64719,
    sha256: '95407d59b7812adf8882de14e23300d090cac1e8bc7b5b9ef5936316098b4bc2',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/plate_pinch.mp4': {
    bytes: 63700,
    sha256: '0fb327eed8dfade27a6c97347a27c1570597e0b76aaafe7fa9f54c90df8c1295',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/power_clean.mp4': {
    bytes: 75299,
    sha256: '246b5c816950f43a97eee32c82a3cfec0558d2d6c8fd311ef29b9e0eb85f083b',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/power_snatch.mp4': {
    bytes: 76788,
    sha256: '90faa3a2ad40821e3ec7de86d1fc81a106ffc96146dfd38e6235d0e0315ccc9a',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/push_jerk.mp4': {
    bytes: 72931,
    sha256: '885fe25d5e7d3d9860cec7ec9559e37cf43fde9f216e9da815efbb393e3bc898',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/push_press.mp4': {
    bytes: 81088,
    sha256: 'b8ff4ae0297726881cc6cd120ad6ac41ef66678b40712605b634544eb1e2d61b',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/rdl.mp4': {
    bytes: 75266,
    sha256: '9bddd5f9e9cf9293afe030a512edcd7117b960363db946b7ab678bfce04af3ff',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/renegade_row.mp4': {
    bytes: 74086,
    sha256: 'edda28a1aa8093ed5af812cff1544cf4676207134268ca7da5d1ac5b67f33430',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 710,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/rope_climb.mp4': {
    bytes: 64449,
    sha256: '7aaa530ea3ceb303fea24d26753a968173a632861a78795fe37374ff854ce3df',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/sandbag_carry.mp4': {
    bytes: 68079,
    sha256: '6a64c5ec13c21eebba4de4a6e75b2db7c78b03a9051d99c25379f44f7c5fab63',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/sandbag_load.mp4': {
    bytes: 68079,
    sha256: '6a64c5ec13c21eebba4de4a6e75b2db7c78b03a9051d99c25379f44f7c5fab63',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/sandbag_over_bar.mp4': {
    bytes: 68079,
    sha256: '6a64c5ec13c21eebba4de4a6e75b2db7c78b03a9051d99c25379f44f7c5fab63',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/sandbag_shoulder.mp4': {
    bytes: 68079,
    sha256: '6a64c5ec13c21eebba4de4a6e75b2db7c78b03a9051d99c25379f44f7c5fab63',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/sandbag_toss.mp4': {
    bytes: 68079,
    sha256: '6a64c5ec13c21eebba4de4a6e75b2db7c78b03a9051d99c25379f44f7c5fab63',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/scapular_pullup.mp4': {
    bytes: 69997,
    sha256: '3389f94b9ae21ed6153d41cb78cb91ffbbe5f9575d60de5b74f6e5fa559ef7d9',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 852,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/shield_carry.mp4': {
    bytes: 40219,
    sha256: 'f7418958dee063a0bc9dea2c5ff675e4c659c0e0e7b152cfad73fed252ae836a',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 1 frame rendered by scripts/render-exercise-videos.mjs)',
    width: 714,
    height: 476,
    durationSec: 4,
    frames: 1,
  },
  'motion/sled_drag.mp4': {
    bytes: 61169,
    sha256: '09b6312f96858c9308de103f59283265f3e2a8d659d9adf88d942ff93ff6c360',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/sled_push.mp4': {
    bytes: 69889,
    sha256: '07a110cf2e5cfa30e20cc2e5260699efc8fd635ce0c4d9af5d395f8abfd08124',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/sled_push_sprint.mp4': {
    bytes: 53867,
    sha256: '792886f0aca3dee38032103cb328bf18dd704668349cf6b01d7c4e4aa14baed8',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/snatch.mp4': {
    bytes: 74555,
    sha256: 'fd11625d3016eab36b324b20919e747aa916bff20f774f5648f8611da17b6ef1',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/snatch_balance.mp4': {
    bytes: 86283,
    sha256: 'be34101c34b776ec04672dcd242628a558a144ac46bed1ff893d668b2a53d283',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/snatch_grip_rdl.mp4': {
    bytes: 84244,
    sha256: '04d21a5d42af04871c67bc013fa451647ffa78ee960994f978c709396915865c',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/snatch_pull.mp4': {
    bytes: 84442,
    sha256: 'bb3fc5802f3b6fbc68d97729b669cdb42f5e90e0b5d1d03bd519acf111e34159',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/split_jerk.mp4': {
    bytes: 77352,
    sha256: '697a9175c6510cc44eadc2798731aba87fafa2923609a70f169094cd0aa25007',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/split_squat.mp4': {
    bytes: 53816,
    sha256: '432017213668479ee46b0b1e0e4a175431aa85d3db6741815656a7e4e1ce7eb5',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 318,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/squat.mp4': {
    bytes: 78732,
    sha256: '2779d5416fb7b70521d085ac77c5c129b0374ca2b74fae41f61349875f132a92',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/step_down.mp4': {
    bytes: 54201,
    sha256: 'a7368b3bd0189f1333ffbe77b0652613fa4b22db4a182bae4afc541929e6649a',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/stone_lift.mp4': {
    bytes: 74291,
    sha256: '4c99c7df32ab29c986d805304dfff0dcb82f2a322e416f14d8d48dab9733efef',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/sumo_dl.mp4': {
    bytes: 88846,
    sha256: '990e724cb55906d079ddfeb98f220c29860caaf462caf75d60b07810aef92c69',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/tempo_squat.mp4': {
    bytes: 78732,
    sha256: '2779d5416fb7b70521d085ac77c5c129b0374ca2b74fae41f61349875f132a92',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/tire_flip.mp4': {
    bytes: 94094,
    sha256: '151de4261968a9278e589b3bc830be7c157628db3613149029321b4aebe2d184',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/toes_to_bar.mp4': {
    bytes: 68511,
    sha256: 'b810e476954e3dbac14ced31d89720490a0ccd8513a647911f75c917497923fd',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 852,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/truck_pull.mp4': {
    bytes: 65105,
    sha256: '38f3f37ddd7d423c48a9e485aea80eca81a287f09565e87964b4c2ce125a1845',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/viking_press.mp4': {
    bytes: 111773,
    sha256: '7f7f15ce25cf43ccbabc587bc14fc874f6bac6f494be3739c889b0bc6e4d994f',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/yoke_walk.mp4': {
    bytes: 71276,
    sha256: '13c1c86584ac08ffbe38692ca2aaa0f1933463ebc9f916fa6201cfdc9564a200',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'motion/zercher_carry.mp4': {
    bytes: 72319,
    sha256: '0ad712fc4aa5031596598e91f253ca9bf662e973deae8b7a4a89115c9eb14e36',
    kind: 'motion',
    bundle: true,
    license:
      'LibreFit README image declaration (AI images, provided without restriction / as is); locally rendered animatic, not live footage',
    attribution:
      'LibreFitOrg/LibreFit @ d89aecaa953344da56f3dc5bc04a97770b307054 (AI images, provided without restriction / as is; animatic from 2 frames rendered by scripts/render-exercise-videos.mjs)',
    width: 720,
    height: 476,
    durationSec: 3.3,
    frames: 2,
  },
  'namnq/abdominal-barbell-rollouts.mp4': {
    bytes: 519049,
    sha256: '69dc3b52cfe51a0b028502897a0011a1727d557a975dd943b467bc6a6cd3bfff',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 8,
  },
  'namnq/barbell-back-squat.mp4': {
    bytes: 589793,
    sha256: 'efeb07ad150adda0c4fb9c54ef8935d6ba72b20cbb9eb44fe83048b0725163f6',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 8,
  },
  'namnq/barbell-bench-press.mp4': {
    bytes: 413322,
    sha256: '2f0a6b3de577c7dddebfd961cc5adc0830e0075139e1d9712baedfb837cb137d',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 5.67,
  },
  'namnq/barbell-hip-thrust.mp4': {
    bytes: 479580,
    sha256: '5a398e255028ed9b9344872d33cc23b0df577665b03ae6590c808cc7f8510e44',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 7.04,
  },
  'namnq/bench-supported-dumbbell-external-rotation.mp4': {
    bytes: 443139,
    sha256: '276045046ad8ef47db0582562ec1f4293dcf759f582f59ef8c36d83db48a916f',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 6.83,
  },
  'namnq/bent-over-row.mp4': {
    bytes: 531910,
    sha256: 'bc4a8c75c6a3896f7206dcc12b9c31059f3a5c697d135a6b917bdd78636a0157',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 8,
  },
  'namnq/bulgarian-split-squat.mp4': {
    bytes: 411600,
    sha256: 'fa41dcfd526d919426e7594e1d8ee9631cfe1b1581dcfd2e19e18ac37245f888',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 5.5,
  },
  'namnq/cable-face-pull.mp4': {
    bytes: 615686,
    sha256: 'de7c3b05146ac0042ea0d6786bea7aff06215c1580a82dfb64fc887e9b0948a0',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 6.5,
  },
  'namnq/cable-hip-abduction.mp4': {
    bytes: 350458,
    sha256: 'de7685b61d4b5fead2a0b1e291621d90c8416a299b9bbe5a461ed152ccbd8050',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 8,
  },
  'namnq/cable-tricep-extension-with-v-bar.mp4': {
    bytes: 494811,
    sha256: 'a7a3a90900cd982de26ca8fd1d2c149128800100ee501665909da4be922a2ebc',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 7.67,
  },
  'namnq/deadlifts.mp4': {
    bytes: 683545,
    sha256: '20e2f6fd753ad81b4d4e55a03104afafd457cdda586e97c8cb843343c1c93c88',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 10.17,
  },
  'namnq/dumbbell-bench-press.mp4': {
    bytes: 535961,
    sha256: '4a672966883d6720d51e95463ea0d2ea3f21aa4446ce3577dfd51e223f176dc9',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 7.5,
  },
  'namnq/dumbbell-lateral-raise.mp4': {
    bytes: 317798,
    sha256: 'a9add5a9e8d0aaa4b5667bc11e3422c802a3a35942011de18cfd04b37d1f3e18',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 6.83,
  },
  'namnq/dumbbell-reverse-fly-on-incline-bench.mp4': {
    bytes: 257009,
    sha256: '3d71456f0c94b9ce46eb9b8b9074cd957f4afbd3482db66bb83ef55e13b5bd68',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 4.83,
  },
  'namnq/dumbbell-shrug.mp4': {
    bytes: 395334,
    sha256: '10a75b59e6f8a6fabe17a3d6541da6e252c22edfe266ccaf6765f5e40215d8fb',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 8,
  },
  'namnq/farmers-walk.mp4': {
    bytes: 727110,
    sha256: '469d4731aac5046ee4d9c3a9a71b6338f1f1065139e55519b5cdd54b10bda976',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 6.5,
  },
  'namnq/front-squat.mp4': {
    bytes: 585415,
    sha256: '803dc28e89b7708b14872c257f9b0f1773dfbcd216f1c9567aafd61c1704c92d',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 6.83,
  },
  'namnq/glute-ham-raise.mp4': {
    bytes: 462694,
    sha256: '5d7c3eb7500ad686e98324ab006a02a0139adefeb6970825b14fbca453b56726',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 6.5,
  },
  'namnq/good-mornings.mp4': {
    bytes: 441917,
    sha256: 'bf14b80adcbdba7951b9260e0ce4851d5879f5008421a7cbd02115b34724d38b',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 8,
  },
  'namnq/leg-press.mp4': {
    bytes: 667366,
    sha256: '8c176158b027eef44a33513b04cf83559605ce1b5237b48eeaf1fb9d03fcca76',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 8,
  },
  'namnq/machine-hack-squat.mp4': {
    bytes: 750603,
    sha256: '2ffcdc5d4cbf60039907ac528d9d1c20dc10c0752febaadb76fd7a72cc87b984',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 8,
  },
  'namnq/military-press.mp4': {
    bytes: 570359,
    sha256: '58ea0205a5fa98cd3d5ecb9dc5f1d8ec198a7b5336b505918a0ae4f7df3d1320',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 8,
  },
  'namnq/standing-hammer-curl.mp4': {
    bytes: 268462,
    sha256: 'f90a9a3afe400bb1a303244763a9ad49a933848c07ebb2f44303a4762594a97d',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 5,
  },
  'namnq/standing-machine-calf-raise.mp4': {
    bytes: 457605,
    sha256: '722bcb2ff5d63b6a295d950bdd8b9013d961c289611946f1c207106deefc9844',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 8,
  },
  'namnq/straight-arm-lat-pull-down.mp4': {
    bytes: 641063,
    sha256: 'fa032c542b06b7193fc0818077a4616f30ce8467c5aaef329535497407d9b966',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 8,
  },
  'namnq/tripod-dumbbell-row.mp4': {
    bytes: 388954,
    sha256: 'dd4ef7edc4516c2f2ea46427e201d234ad1ce9c80a2d16cea8452721bcaa84c9',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 6.5,
  },
  'namnq/wide-grip-pull-up.mp4': {
    bytes: 419675,
    sha256: '36cd4dd2c16527e1fc191e5f771a72dd28e4c4e66f8ad29b4af003c2f6ff4e93',
    kind: 'namnq',
    bundle: true,
    license: 'CC0-1.0',
    attribution: 'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark)',
    width: 1280,
    height: 720,
    durationSec: 5.83,
  },
  'posters/ab_rollout.webp': {
    bytes: 10670,
    sha256: '95dcad6e6264692126411aa72b1e76b65c75f85e104052b191cee3db16eba2c7',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/back_squat.webp': {
    bytes: 12944,
    sha256: '06c5c335452b34708b0cfa3e753519bb197f03c764c987d172200c722b074bcb',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/bench_bar.webp': {
    bytes: 14320,
    sha256: '33b5e0382f27eb0b9bab3cfeb1ec663f5d2bb644d6a57f68f09b80912753d1b9',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/bulgarian_split.webp': {
    bytes: 15288,
    sha256: 'b6185e8688878747738f68207a696288cbfb36e9e4593a6cd2b9578fed1ae58c',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/cable_pullover_standing.webp': {
    bytes: 17798,
    sha256: '955633fe7d31e66300bc3e381a8aca017095ce3b611fab848a01c69a616608a7',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/calf_raise.webp': {
    bytes: 13830,
    sha256: '710d9e7e103bdfb46aff1c43dce3051e7c3bdb33cd935080e1644b20926cc8ca',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/db_press.webp': {
    bytes: 12440,
    sha256: '248dea8c85684f4cbbaba98ad8d301dfe3925277cee4535dccbf72842da561b0',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/db_shrug.webp': {
    bytes: 13472,
    sha256: '64977921e18e440a9bcec703d1d0f62ea90666dbba5304b6099d8a0450deb614',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/deadlift.webp': {
    bytes: 13608,
    sha256: 'd6ee9f6f4ce9ee349d1ab1b6ff65c1502f11c416f772eb37794f4007b1079f7e',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/deadlift_max.webp': {
    bytes: 13608,
    sha256: 'd6ee9f6f4ce9ee349d1ab1b6ff65c1502f11c416f772eb37794f4007b1079f7e',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/external_rotation.webp': {
    bytes: 16502,
    sha256: '330cbe2302e5354d6055665ce201fe666d75d465333720ff5905f77be37aad94',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/face_pull.webp': {
    bytes: 14714,
    sha256: '720c7d934fab5f343b6836b8cd0397c33daacb220d5261e77dc3e449a73dcef5',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/farmers_walk_heavy.webp': {
    bytes: 14484,
    sha256: 'c283b274fd6e4a9fcc859d8874f95dcba114896269a7e1a7f2f3d99c35119619',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/front_squat.webp': {
    bytes: 18100,
    sha256: '6a439eef4f289bcc0cbbd913adece06df4decece3d244f6bf5730a941ca91074',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/glute_ham_raise.webp': {
    bytes: 14296,
    sha256: '335f72c43e4e42f235f29f4b91c7984d228a31bfb2bad55df522ab5c18528513',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/good_morning.webp': {
    bytes: 12842,
    sha256: '8daf4792ead3ba3401dd815f58f527134518b258f0d58b8c2a9b0a60f20ab816',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/hack_squat.webp': {
    bytes: 13840,
    sha256: '4c063f6b2147cfb2836343c345ed76df18ddda643c2dd5a20f60aaab632bf5b8',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/hammer_curl.webp': {
    bytes: 12472,
    sha256: '968866811b38a0863675221376b2069748afe73e713bad0e36dbd541bb9fec00',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/hip_abduction_band.webp': {
    bytes: 13210,
    sha256: '7c62b8d84ebabb0666b5f9305d34dd049596203d1bc0f38322f96171f89918e1',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/hip_thrust.webp': {
    bytes: 11878,
    sha256: 'e4fdf1d0d7722b44ee6a671ac3e586c74b66246306b9d3b5ace8bf7156c750b8',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/lateral_raise.webp': {
    bytes: 12092,
    sha256: '4ce64a73a4487adc7d6018b6cadf34083a1e973766b8dbbc05c57153d6057219',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/leg_press.webp': {
    bytes: 14636,
    sha256: 'c0ae5f9337cb539042bcffc56b9881d22ec2b5fb5987ce55430a68beb39de8dd',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/ohp.webp': {
    bytes: 14818,
    sha256: '29d418edbc12d6db67f85aa6edc0d7515c2ee1316ae08d56220f2d644b48c65d',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/pullup.webp': {
    bytes: 16520,
    sha256: '41b6cbb3b14f71d16169b41bf1d3158894acd7492734b50b40c78f83fbd58e4e',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/reverse_fly.webp': {
    bytes: 11572,
    sha256: 'cdc6d9aff96dc842382693cabfa1715ba380a5e45c572ed39d3ab686bb0592b6',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/row_bar.webp': {
    bytes: 12326,
    sha256: '908d3643bc7d1dd5e92704dad12aa74b4bb975bf101eefef73749096d9e8fdf9',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/row_db.webp': {
    bytes: 13166,
    sha256: '5e92748d652e401a14a9cee5fec25b00060d75fbfca191b26f6b32ed1517693c',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
  'posters/tricep_pushdown.webp': {
    bytes: 17652,
    sha256: '1f992095743861da8536dde4d228133dc0a3bb68c683d4af3fc83645fb084db5',
    kind: 'poster',
    bundle: true,
    license: 'CC0-1.0',
    attribution:
      'namnq/workout-free-videos v2.2.0 (CC0-1.0; AI-generated demo reviewed by author; no watermark) (poster frame)',
    width: 480,
    height: 270,
  },
};

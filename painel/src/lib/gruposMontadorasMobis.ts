/** Grupos de apresentação da biblioteca nacional (PR #537).
 * Não são taxonomia de aplicação, estoque, prova de fabricação ou cobertura comercial.
 * Picapes é subdivisão visual; as marcas não são exclusivas de um grupo.
 * Pesados usa o glifo neutro de montadora: caminhão leve não representa caminhão pesado.
 */
export const GRUPOS_MONTADORAS_MOBIS = [
  {
    "id": "utilitarios-diesel",
    "nome": "Utilitários diesel",
    "icone": "veiculo.furgao",
    "marcas": [
      "Hyundai",
      "Kia",
      "Mitsubishi",
      "Toyota",
      "Ford",
      "Chevrolet",
      "Nissan",
      "Volkswagen",
      "Fiat",
      "Renault",
      "Mercedes-Benz",
      "Iveco",
      "Peugeot",
      "Citroën",
      "RAM",
      "Foton",
      "JAC"
    ]
  },
  {
    "id": "passeio-suv",
    "nome": "Passeio / SUV",
    "icone": "veiculo.suv",
    "marcas": [
      "Chevrolet",
      "Fiat",
      "Volkswagen",
      "Ford",
      "Renault",
      "Toyota",
      "Honda",
      "Hyundai",
      "Kia",
      "Nissan",
      "Mitsubishi",
      "Jeep",
      "Peugeot",
      "Citroën",
      "Suzuki"
    ]
  },
  {
    "id": "picapes",
    "nome": "Picapes",
    "icone": "veiculo.picape",
    "marcas": [
      "Mitsubishi",
      "Toyota",
      "Ford",
      "Chevrolet",
      "Nissan",
      "Volkswagen",
      "Fiat",
      "RAM",
      "Renault",
      "JAC",
      "Foton"
    ]
  },
  {
    "id": "pesados",
    "nome": "Caminhões e ônibus",
    "icone": "tipo.montadora",
    "marcas": [
      "Mercedes-Benz",
      "Volkswagen",
      "Volvo",
      "Scania",
      "Iveco",
      "DAF",
      "Ford",
      "Agrale",
      "Foton"
    ]
  },
  {
    "id": "premium",
    "nome": "Premium",
    "icone": "veiculo.passeio",
    "marcas": [
      "Audi",
      "BMW",
      "Mercedes-Benz",
      "Volvo",
      "Land Rover",
      "Jaguar",
      "Porsche",
      "MINI",
      "Lexus"
    ]
  },
  {
    "id": "motocicletas",
    "nome": "Motos",
    "icone": "veiculo.moto",
    "marcas": [
      "Honda",
      "Yamaha",
      "Suzuki",
      "Kawasaki",
      "BMW",
      "Royal Enfield",
      "Triumph",
      "Shineray",
      "Dafra",
      "Bajaj"
    ]
  },
  {
    "id": "eletrificados-novas-marcas",
    "nome": "Eletrificados e novas marcas",
    "icone": "combustivel.eletrico",
    "marcas": [
      "BYD",
      "GWM",
      "CAOA Chery",
      "Geely",
      "Omoda",
      "Jaecoo",
      "GAC",
      "Leapmotor",
      "Jetour",
      "Changan",
      "Denza",
      "Zeekr",
      "MG",
      "JAC"
    ]
  }
] as const;

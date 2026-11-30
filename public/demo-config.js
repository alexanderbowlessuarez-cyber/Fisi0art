// Copy of config.json used only when the page is opened without server.js (demo mode).
// Regenerate after editing config.json:  node build-demo.js
window.FISIOART_CONFIG = {
  "business": {
    "name": "FisiOart",
    "tagline": "El arte de la rehabilitación",
    "phone": "+591 60367777",
    "whatsapp": "+591 60367777",
    "whatsappUrl": "https://wa.link/ralseb",
    "email": "",
    "city": "Santa Cruz de la Sierra, Bolivia",
    "locations": [
      {
        "label": "Sede central",
        "address": "Av. Piraí 340, Santa Cruz de la Sierra",
        "mapsUrl": "https://www.google.com/maps/search/?api=1&query=-17.7920128,-63.1984569",
        "capacity": {
          "clinic": 3,
          "group": 15
        }
      },
      {
        "label": "Segunda sede",
        "address": "Santa Cruz de la Sierra (ver en el mapa)",
        "mapsUrl": "https://www.google.com/maps/search/?api=1&query=-17.7509380,-63.1854590",
        "capacity": {
          "clinic": 3,
          "group": 15
        }
      }
    ],
    "instagram": "Fisioart.scz",
    "facebook": "https://www.facebook.com/Fisioart.rehabilitacion",
    "tiktok": "fisioart.sc"
  },
  "timezone": "America/La_Paz",
  "slotMinutes": 30,
  "minNoticeHours": 2,
  "maxDaysAhead": 45,
  "closedDates": [
    "2026-12-25",
    "2027-01-01"
  ],
  "pools": {
    "clinic": {
      "capacity": 3
    },
    "group": {
      "capacity": 15
    }
  },
  "services": [
    {
      "id": "valoracion",
      "pool": "clinic",
      "duration": 60,
      "price": "",
      "name": {
        "es": "Valoración fisioterapéutica",
        "en": "Physiotherapy assessment"
      },
      "description": {
        "es": "Primera consulta: evaluamos tu postura, movilidad y dolor para diseñar un plan de tratamiento a tu medida.",
        "en": "First visit: we assess your posture, mobility and pain to design a treatment plan around you."
      },
      "schedule": {
        "1": [
          [
            "08:00",
            "12:00"
          ],
          [
            "14:00",
            "18:00"
          ]
        ],
        "2": [
          [
            "08:00",
            "12:00"
          ],
          [
            "14:00",
            "18:00"
          ]
        ],
        "3": [
          [
            "08:00",
            "12:00"
          ],
          [
            "14:00",
            "18:00"
          ]
        ],
        "4": [
          [
            "08:00",
            "12:00"
          ],
          [
            "14:00",
            "18:00"
          ]
        ],
        "5": [
          [
            "08:00",
            "12:00"
          ],
          [
            "14:00",
            "18:00"
          ]
        ],
        "6": [
          [
            "08:00",
            "12:00"
          ]
        ]
      }
    },
    {
      "id": "terapia-manual",
      "pool": "clinic",
      "duration": 45,
      "price": "",
      "name": {
        "es": "Terapia manual y rehabilitación",
        "en": "Manual therapy & rehab"
      },
      "description": {
        "es": "Movilización articular, liberación miofascial y ejercicio terapéutico para recuperar función tras una lesión.",
        "en": "Joint mobilisation, myofascial release and therapeutic exercise to restore function after injury."
      },
      "schedule": {
        "1": [
          [
            "08:00",
            "12:00"
          ],
          [
            "14:00",
            "19:00"
          ]
        ],
        "2": [
          [
            "08:00",
            "12:00"
          ],
          [
            "14:00",
            "19:00"
          ]
        ],
        "3": [
          [
            "08:00",
            "12:00"
          ],
          [
            "14:00",
            "19:00"
          ]
        ],
        "4": [
          [
            "08:00",
            "12:00"
          ],
          [
            "14:00",
            "19:00"
          ]
        ],
        "5": [
          [
            "08:00",
            "12:00"
          ],
          [
            "14:00",
            "19:00"
          ]
        ],
        "6": [
          [
            "08:00",
            "13:00"
          ]
        ]
      }
    },
    {
      "id": "fisioterapia-deportiva",
      "pool": "clinic",
      "duration": 60,
      "price": "",
      "name": {
        "es": "Fisioterapia deportiva",
        "en": "Sports physiotherapy"
      },
      "description": {
        "es": "Prevención, recuperación y readaptación para deportistas de todos los niveles. También atendemos en eventos.",
        "en": "Prevention, recovery and return-to-sport for athletes of every level. We also cover events."
      },
      "schedule": {
        "1": [
          [
            "14:00",
            "19:00"
          ]
        ],
        "3": [
          [
            "14:00",
            "19:00"
          ]
        ],
        "5": [
          [
            "14:00",
            "19:00"
          ]
        ],
        "6": [
          [
            "08:00",
            "13:00"
          ]
        ]
      }
    },
    {
      "id": "masaje-terapeutico",
      "pool": "clinic",
      "duration": 60,
      "price": "",
      "name": {
        "es": "Masaje terapéutico y ultrasonido",
        "en": "Therapeutic massage & ultrasound"
      },
      "description": {
        "es": "Alivio de tensión muscular y contracturas combinando masaje manual con ultrasonido terapéutico.",
        "en": "Relief for muscle tension and knots, combining hands-on massage with therapeutic ultrasound."
      },
      "schedule": {
        "2": [
          [
            "09:00",
            "12:00"
          ],
          [
            "14:00",
            "19:00"
          ]
        ],
        "4": [
          [
            "09:00",
            "12:00"
          ],
          [
            "14:00",
            "19:00"
          ]
        ],
        "6": [
          [
            "09:00",
            "13:00"
          ]
        ]
      }
    },
    {
      "id": "estiramiento-grupal",
      "pool": "group",
      "duration": 60,
      "price": "",
      "step": 60,
      "name": {
        "es": "Clase grupal de movilidad",
        "en": "Group mobility class"
      },
      "description": {
        "es": "Sesión guiada de estiramiento y movilidad en grupo. Ideal para equipos, gimnasios y empresas.",
        "en": "Guided group stretching and mobility session. Great for teams, gyms and companies."
      },
      "schedule": {
        "2": [
          [
            "18:00",
            "19:00"
          ]
        ],
        "4": [
          [
            "18:00",
            "19:00"
          ]
        ],
        "6": [
          [
            "08:00",
            "09:00"
          ]
        ]
      }
    }
  ]
};

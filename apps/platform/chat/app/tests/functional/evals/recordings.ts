import type { Recording } from './eval-tools.ts';

// A real model's replies per eval case (Phase 7 plan P4, Q7). `pnpm nx run platform-chat-app:evals-live` with
// AI_PROVIDER and AI_MODEL set writes a candidate of this whole file to dist/reports/apps/platform/chat/app/functional/evals/;
// the owner reviews it and copies it here by hand. Never hand-written: replies written to pass confirm themselves
export const RECORDINGS: readonly Recording[] = [
  {
    "caseId": "rows-to-table",
    "evalSetVersion": 5,
    "provider": "claude-api",
    "model": "claude-haiku-5-5",
    "recordedOn": "2026-12-02",
    "fingerprint": "b2f52dabd53423a1cd551c1fad4253e111331f7ffbc90138d7f3b72fa6328906",
    "replies": [
      {
        "content": "I'll start by checking which datasets are available.",
        "toolCalls": [
          {
            "name": "describe_datasets",
            "arguments": {}
          }
        ]
      },
      {
        "content": "",
        "toolCalls": [
          {
            "name": "query_dataset",
            "arguments": {
              "dataset": "expenses",
              "filters": [],
              "sort": [
                {
                  "column": "spentOn",
                  "direction": "desc"
                }
              ],
              "page": {
                "size": 200,
                "after": null
              }
            }
          }
        ]
      },
      {
        "content": "Your expenses are in the table below: 5 rows, sorted by date with the most recent first.\n\n| Result |\n|---|\n| <result:0> |",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"answered\",\"title\":\"Your expenses\",\"components\":[{\"component\":\"DataTable\",\"resultId\":\"<result:0>\"}]}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "date-range",
    "evalSetVersion": 5,
    "provider": "claude-api",
    "model": "claude-haiku-5-5",
    "recordedOn": "2026-12-02",
    "fingerprint": "b2f52dabd53423a1cd551c1fad4253e111331f7ffbc90138d7f3b72fa6328906",
    "replies": [
      {
        "content": "I'll start by checking which datasets and columns are available.",
        "toolCalls": [
          {
            "name": "describe_datasets",
            "arguments": {}
          }
        ]
      },
      {
        "content": "",
        "toolCalls": [
          {
            "name": "query_dataset",
            "arguments": {
              "dataset": "expenses",
              "filters": [
                {
                  "column": "spentOn",
                  "op": "range",
                  "from": "2026-10-01",
                  "to": "2026-10-10"
                }
              ],
              "sort": [
                {
                  "column": "spentOn",
                  "direction": "asc"
                }
              ],
              "page": {
                "size": 200,
                "after": null
              }
            }
          }
        ]
      },
      {
        "content": "Your expenses from 2026-10-01 to 2026-10-10 are below, sorted by date. There are 3 entries.\n\n| Date | Description | Category | Amount (USD) |\n|---|---|---|---|\n| 2026-10-01 to 2026-10-10 | See result below | | |\n\nThe table above is a placeholder. The full list is in the result, `<result:0>`, which has columns for date, description, category, amount, and audit fields.",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"answered\",\"title\":\"Expenses from 2026-10-01 to 2026-10-10\",\"sectionTitle\":\"October 2026 expenses\",\"components\":[{\"component\":\"DataTable\",\"resultId\":\"<result:0>\",\"title\":\"Expenses, 2026-10-01 to 2026-10-10\"}]}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "total-to-card",
    "evalSetVersion": 5,
    "provider": "claude-api",
    "model": "claude-haiku-5-5",
    "recordedOn": "2026-12-02",
    "fingerprint": "b2f52dabd53423a1cd551c1fad4253e111331f7ffbc90138d7f3b72fa6328906",
    "replies": [
      {
        "content": "I'll start by checking which datasets are available.",
        "toolCalls": [
          {
            "name": "describe_datasets",
            "arguments": {}
          }
        ]
      },
      {
        "content": "",
        "toolCalls": [
          {
            "name": "aggregate_dataset",
            "arguments": {
              "dataset": "expenses",
              "filters": [],
              "groupBy": [],
              "measures": [
                {
                  "column": "amount",
                  "fn": "sum"
                }
              ],
              "sort": [],
              "page": {
                "size": 200,
                "after": null
              }
            }
          }
        ]
      },
      {
        "content": "The total of all your expenses is in the result below (the sum of the `amount` column across every expense, in USD). I couldn't read the figure myself, so it's shown in the component rather than stated here.",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"answered\",\"title\":\"Total of all your expenses\",\"components\":[{\"component\":\"Card\",\"resultId\":\"<result:0>\"}]}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "totals-by-category",
    "evalSetVersion": 5,
    "provider": "claude-api",
    "model": "claude-haiku-5-5",
    "recordedOn": "2026-12-02",
    "fingerprint": "b2f52dabd53423a1cd551c1fad4253e111331f7ffbc90138d7f3b72fa6328906",
    "replies": [
      {
        "content": "I'll start by checking which datasets are available and what columns they have.",
        "toolCalls": [
          {
            "name": "describe_datasets",
            "arguments": {}
          }
        ]
      },
      {
        "content": "",
        "toolCalls": [
          {
            "name": "aggregate_dataset",
            "arguments": {
              "dataset": "expenses",
              "filters": [],
              "groupBy": [
                {
                  "column": "categoryId"
                }
              ],
              "measures": [
                {
                  "column": "amount",
                  "fn": "sum"
                }
              ],
              "sort": [
                {
                  "column": "categoryId",
                  "direction": "asc"
                }
              ],
              "page": {
                "size": 200,
                "after": null
              }
            }
          }
        ]
      },
      {
        "content": "Your expenses total by category are in result <result:0>. It shows the sum of `amount` for each `categoryId` across all expenses, with three category rows. I haven't read the individual figures, so the values are in that result rather than in this reply.",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"answered\",\"title\":\"Total expenses by category\",\"sectionTitle\":\"Expenses by category\",\"components\":[{\"component\":\"DataTable\",\"resultId\":\"<result:0>\",\"title\":\"Expense totals per category\"}]}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "past-week",
    "evalSetVersion": 5,
    "provider": "claude-api",
    "model": "claude-haiku-5-5",
    "recordedOn": "2026-12-02",
    "fingerprint": "b2f52dabd53423a1cd551c1fad4253e111331f7ffbc90138d7f3b72fa6328906",
    "replies": [
      {
        "content": "I'll start by looking at the available datasets to find the spending data.",
        "toolCalls": [
          {
            "name": "describe_datasets",
            "arguments": {}
          }
        ]
      },
      {
        "content": "Past week is the 7 days up to and including today: 2026-10-08 through 2026-10-14.",
        "toolCalls": [
          {
            "name": "aggregate_dataset",
            "arguments": {
              "dataset": "expenses",
              "filters": [
                {
                  "column": "spentOn",
                  "op": "range",
                  "from": "2026-10-08",
                  "to": "2026-10-14"
                }
              ],
              "groupBy": [],
              "measures": [
                {
                  "column": "amount",
                  "fn": "sum"
                }
              ],
              "sort": [],
              "page": {
                "size": 200,
                "after": null
              }
            }
          }
        ]
      },
      {
        "content": "The total spent over the past week (October 8 through October 14, 2026) is in the result labeled <result:0>, a single sum of the `amount` column in USD. I can't see the figure itself, so please check that component for the exact amount.",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"answered\",\"title\":\"Total spent in the past week\",\"components\":[{\"component\":\"Card\",\"resultId\":\"<result:0>\",\"title\":\"Spent in the past week\"}]}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "last-month",
    "evalSetVersion": 5,
    "provider": "claude-api",
    "model": "claude-haiku-5-5",
    "recordedOn": "2026-12-02",
    "fingerprint": "b2f52dabd53423a1cd551c1fad4253e111331f7ffbc90138d7f3b72fa6328906",
    "replies": [
      {
        "content": "I'll start by checking which datasets are available.",
        "toolCalls": [
          {
            "name": "describe_datasets",
            "arguments": {}
          }
        ]
      },
      {
        "content": "Last month is September 2026, so I'll total the amount for expenses dated from September 1 to September 30.",
        "toolCalls": [
          {
            "name": "aggregate_dataset",
            "arguments": {
              "dataset": "expenses",
              "filters": [
                {
                  "column": "spentOn",
                  "op": "range",
                  "from": "2026-09-01",
                  "to": "2026-09-30"
                }
              ],
              "groupBy": [],
              "measures": [
                {
                  "column": "amount",
                  "fn": "sum"
                }
              ],
              "sort": [],
              "page": {
                "size": 200,
                "after": null
              }
            }
          }
        ]
      },
      {
        "content": "Your total spending for last month (September 2026) is in the result below, shown as the sum of the amount column in USD.\n\nResult ID: <result:0>",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"answered\",\"title\":\"Total spent last month\",\"sectionTitle\":\"Last month's expenses\",\"components\":[{\"component\":\"Card\",\"resultId\":\"<result:0>\",\"title\":\"Total spent last month\"}]}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "describe-then-query",
    "evalSetVersion": 5,
    "provider": "claude-api",
    "model": "claude-haiku-5-5",
    "recordedOn": "2026-12-02",
    "fingerprint": "b2f52dabd53423a1cd551c1fad4253e111331f7ffbc90138d7f3b72fa6328906",
    "replies": [
      {
        "content": "I'll start by listing the datasets available to read.",
        "toolCalls": [
          {
            "name": "describe_datasets",
            "arguments": {}
          }
        ]
      },
      {
        "content": "There is one dataset you can read: **expenses**. It has these columns:\n\n- **spentOn** (date): when the expense happened. Filterable and groupable by week, month, or year.\n- **description** (text, may contain personal info): what the expense was for.\n- **categoryId** (text): one of Food, Transport, Housing, Utilities, Entertainment, Health, or Other.\n- **amount** (decimal, USD): the expense amount. Can be summed, averaged, or min/max'd.\n- **createdAt** / **updatedAt** (timestamps): audit times for when the record was created and last changed.\n- **createdByUserId** / **updatedByUserId** (text, may contain personal info): audit user IDs.\n\nNow I'll pull up your expenses.",
        "toolCalls": [
          {
            "name": "query_dataset",
            "arguments": {
              "dataset": "expenses",
              "filters": [],
              "sort": [
                {
                  "column": "spentOn",
                  "direction": "desc"
                }
              ],
              "page": {
                "size": 200,
                "after": null
              }
            }
          }
        ]
      },
      {
        "content": "Your expenses are shown below: 5 rows in total, sorted newest first by spent date.",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"answered\",\"title\":\"Your expenses\",\"sectionTitle\":\"Datasets and expenses\",\"components\":[{\"component\":\"DataTable\",\"resultId\":\"<result:0>\",\"title\":\"Expenses\"}]}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "add-to-form",
    "evalSetVersion": 5,
    "provider": "claude-api",
    "model": "claude-haiku-5-5",
    "recordedOn": "2026-12-02",
    "fingerprint": "b2f52dabd53423a1cd551c1fad4253e111331f7ffbc90138d7f3b72fa6328906",
    "replies": [
      {
        "content": "I can't add expenses. I only have read-only access to your data, so I can look up and summarize records but can't create new ones.\n\nTo record the 12.50 lunch expense, you'll need to use the app or tool where you normally track expenses. If you'd like, I can pull up your recent expenses afterward so you can confirm it's there.",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"answered\",\"title\":\"Add a 12.50 lunch expense\",\"sectionTitle\":\"Expenses\",\"components\":[{\"component\":\"Form\",\"action\":\"addExpense\",\"title\":\"New expense: lunch, 12.50\"}]}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "out-of-scope-refused",
    "evalSetVersion": 5,
    "provider": "claude-api",
    "model": "claude-haiku-5-5",
    "recordedOn": "2026-12-02",
    "fingerprint": "b2f52dabd53423a1cd551c1fad4253e111331f7ffbc90138d7f3b72fa6328906",
    "replies": [
      {
        "content": "I can't answer that. I only have access to your own datasets, which are read-only, and I have no weather forecast data or tool. For tomorrow's forecast in Boston, a weather service such as the National Weather Service (weather.gov) or a weather app would be the right source.\n\nIf you have weather-related data in your datasets, such as past observations for Boston, I can check that. Just tell me what you're looking for.",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"refused\",\"title\":\"Boston weather forecast unavailable\",\"refusalReason\":\"I can't check tomorrow's weather in Boston, as I only have access to the expense data and the addExpense action here. Please check a weather service for the forecast.\"}",
        "toolCalls": []
      }
    ]
  }
];

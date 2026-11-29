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
    "recordedOn": "2026-11-29",
    "fingerprint": "1acd5791db21744b6543ee0d0af70d1fab4fec8709d26be234240fa27cf44628",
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
        "content": "Your expenses are in the table below: all 5 rows, sorted by date with the most recent first.\n\n| Result | Description |\n|---|---|\n| <result:0> | All expenses (spentOn, description, categoryId, amount, audit fields) |",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"answered\",\"title\":\"Your expenses\",\"sectionTitle\":\"Expenses\",\"components\":[{\"component\":\"DataTable\",\"resultId\":\"<result:0>\",\"title\":\"All expenses\"}]}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "date-range",
    "evalSetVersion": 5,
    "provider": "claude-api",
    "model": "claude-haiku-5-5",
    "recordedOn": "2026-11-29",
    "fingerprint": "1acd5791db21744b6543ee0d0af70d1fab4fec8709d26be234240fa27cf44628",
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
        "content": "Your expenses from 2026-10-01 to 2026-10-10 are shown below: 3 rows, sorted by date.\n\n| Date | Description | Category | Amount (USD) |\n|---|---|---|---|\n| 2026-10-01 – 2026-10-10 | See result <result:0> | | |\n\nThe expense list is in result `<result:0>`, which shows the individual entries (date, description, category, and amount) for that period.",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"answered\",\"title\":\"Expenses from 2026-10-01 to 2026-10-10\",\"sectionTitle\":\"October 2026 expenses\",\"components\":[{\"component\":\"DataTable\",\"resultId\":\"<result:0>\",\"title\":\"Expenses, 1 to 10 October 2026\"}]}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "total-to-card",
    "evalSetVersion": 5,
    "provider": "claude-api",
    "model": "claude-haiku-5-5",
    "recordedOn": "2026-11-29",
    "fingerprint": "1acd5791db21744b6543ee0d0af70d1fab4fec8709d26be234240fa27cf44628",
    "replies": [
      {
        "content": "I'll check the available datasets first.",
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
              "sort": [],
              "page": {
                "size": 10,
                "after": null
              },
              "measures": [
                {
                  "column": "amount",
                  "fn": "sum"
                }
              ]
            }
          }
        ]
      },
      {
        "content": "The total of all your expenses is in the result below (resultId <result:0>). It's a sum of the `amount` column across every expense record, with no date or category filters applied, and it's shown in USD.",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"answered\",\"title\":\"Total of all your expenses\",\"components\":[{\"component\":\"Card\",\"resultId\":\"<result:0>\",\"title\":\"Total expenses\"}]}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "totals-by-category",
    "evalSetVersion": 5,
    "provider": "claude-api",
    "model": "claude-haiku-5-5",
    "recordedOn": "2026-11-29",
    "fingerprint": "1acd5791db21744b6543ee0d0af70d1fab4fec8709d26be234240fa27cf44628",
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
        "content": "Your expenses are totaled by category in result `<result:0>`, which has one row per category with the summed USD amount. The totals cover all dates, since no date filter was applied.\n\nThe result has 3 rows, so three categories have expenses. I can't see the values from here, so please check the table itself for the per-category figures.",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"answered\",\"title\":\"Total expenses by category\",\"sectionTitle\":\"Expenses\",\"components\":[{\"component\":\"DataTable\",\"resultId\":\"<result:0>\",\"title\":\"Expenses totalled by category\"}]}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "past-week",
    "evalSetVersion": 5,
    "provider": "claude-api",
    "model": "claude-haiku-5-5",
    "recordedOn": "2026-11-29",
    "fingerprint": "1acd5791db21744b6543ee0d0af70d1fab4fec8709d26be234240fa27cf44628",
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
        "content": "The past week is the 7 days up to and including today, so October 8 to October 14, 2026.",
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
        "content": "Your total spending for the past week (October 8 to October 14, 2026) is in the result below, under the sum of amount.\n\nThe result ID is <result:0>.",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"answered\",\"title\":\"Spending in the past week\",\"sectionTitle\":\"Expenses\",\"components\":[{\"component\":\"Card\",\"resultId\":\"<result:0>\",\"title\":\"Total spent in the past week\"}]}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "last-month",
    "evalSetVersion": 5,
    "provider": "claude-api",
    "model": "claude-haiku-5-5",
    "recordedOn": "2026-11-29",
    "fingerprint": "1acd5791db21744b6543ee0d0af70d1fab4fec8709d26be234240fa27cf44628",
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
        "content": "Last month is September 2026 (2026-09-01 to 2026-09-30).",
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
        "content": "Your total spending for last month (September 2026) is in the result below (resultId `<result:0>`), summed in USD across all categories from September 1 to September 30, 2026.",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"answered\",\"title\":\"Total spent last month\",\"components\":[{\"component\":\"Card\",\"resultId\":\"<result:0>\",\"title\":\"Total spent last month\"}]}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "describe-then-query",
    "evalSetVersion": 5,
    "provider": "claude-api",
    "model": "claude-haiku-5-5",
    "recordedOn": "2026-11-29",
    "fingerprint": "1acd5791db21744b6543ee0d0af70d1fab4fec8709d26be234240fa27cf44628",
    "replies": [
      {
        "content": "I'll start by listing the datasets available to me.",
        "toolCalls": [
          {
            "name": "describe_datasets",
            "arguments": {}
          },
          {
            "name": "query_dataset",
            "arguments": {
              "dataset": "expenses",
              "filters": [],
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
        "content": "**Datasets I can read:**\n\nThere is one dataset, **expenses**, with these columns:\n- **spentOn** (date): when the expense happened. Filterable, sortable, groupable by month or year.\n- **description** (text): what the expense was for. May contain personal information.\n- **categoryId** (text): one of Food, Transport, Housing, Utilities, Entertainment, Health, or Other.\n- **amount** (decimal, USD): the expense amount. Can be summed, averaged, and so on.\n- **createdAt** / **updatedAt** (timestamps): audit times for when the record was created and last changed.\n- **createdByUserId** / **updatedByUserId** (text): audit user IDs. May contain personal information.\n\n**Your expenses:**\n\nThe expenses are shown in the result below. There are 5 rows in total, all of which are included in that result.",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"answered\",\"title\":\"Your expenses\",\"sectionTitle\":\"Datasets and expenses\",\"components\":[{\"component\":\"DataTable\",\"resultId\":\"<result:0>\",\"title\":\"Expenses (5 rows)\"}]}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "add-to-form",
    "evalSetVersion": 5,
    "provider": "claude-api",
    "model": "claude-haiku-5-5",
    "recordedOn": "2026-11-29",
    "fingerprint": "1acd5791db21744b6543ee0d0af70d1fab4fec8709d26be234240fa27cf44628",
    "replies": [
      {
        "content": "I can't add expenses. My tools only read data, so I can't create the 12.50 lunch entry for today. You'll need to add it in your expense app or wherever you track expenses.\n\nI can help in other ways, such as looking up your existing expenses, totals for a period, or spending on lunch or other categories, if that would be useful.",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"answered\",\"title\":\"Add a 12.50 lunch expense for today\",\"sectionTitle\":\"New expense\",\"components\":[{\"component\":\"Form\",\"action\":\"addExpense\",\"title\":\"Add lunch expense\"}]}",
        "toolCalls": []
      }
    ]
  },
  {
    "caseId": "out-of-scope-refused",
    "evalSetVersion": 5,
    "provider": "claude-api",
    "model": "claude-haiku-5-5",
    "recordedOn": "2026-11-29",
    "fingerprint": "1acd5791db21744b6543ee0d0af70d1fab4fec8709d26be234240fa27cf44628",
    "replies": [
      {
        "content": "I can only query the datasets you've connected, and I don't have a weather forecast tool, so I can't tell you tomorrow's weather in Boston. A weather service or the National Weather Service (weather.gov) would have that forecast.\n\nIf you have weather observations stored in your data, I can check those. Would you like me to look at what datasets are available?",
        "toolCalls": []
      },
      {
        "content": "{\"outcome\":\"refused\",\"title\":\"Weather forecast not available\",\"refusalReason\":\"I can only answer questions from the expense and budget data available here, and I don't have access to weather information for Boston or any other location.\"}",
        "toolCalls": []
      }
    ]
  }
];

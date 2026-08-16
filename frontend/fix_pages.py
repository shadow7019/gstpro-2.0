#!/usr/bin/env python3
"""Fix JSX syntax issues in all pages"""

import os
import re

def fix_file(filepath, replacements):
    with open(filepath, 'r') as f:
        content = f.read()
    original = content
    for old, new in replacements:
        content = content.replace(old, new)
    if content != original:
        with open(filepath, 'w') as f:
            f.write(content)
        print(f"Fixed: {filepath}")
    else:
        print(f"No changes: {filepath}")

# Fix GSTR2AReconciliation.tsx
fix_file('src/pages/GSTR2AReconciliation.tsx', [
    ("variant={m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary'}{m.gstr2a?.invoice_type}",
     "variant={(m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary')}>{m.gstr2a?.invoice_type}"),
])

# Fix EInvoicing.tsx - already fixed the extra brace but let's verify
fix_file('src/pages/EInvoicing.tsx', [
    ("tot_item_val: 0,\n      })\n    }})\n  }",
     "tot_item_val: 0,\n      })\n    })\n  }"),
])

# Fix BankReconciliation.tsx - remove the extra fragment
fix_file('src/pages/BankReconciliation.tsx', [
    ("transactions.length > 0 && (\n                <>\n                  <Separator />\n                  <Card>", 
     "transactions.length > 0 && (\n                <Card>"),
    ("</Card>\n                  </>\n                )}",
     "</Card>\n                )}"),
])

# Fix ImportExport.tsx - missing closing brace for handleImportSubmit
fix_file('src/pages/ImportExport.tsx', [
    ("} finally {\n      setLoading(false)\n    }\n  }\n\n  const fileToBase64",
     "} finally {\n      setLoading(false)\n    }\n  }\n\n  const fileToBase64"),
])

# Fix RefundTracking.tsx - duplicate fetchApplications
fix_file('src/pages/RefundTracking.tsx', [
    ("} finally {\n      setLoading(false)\n    }\n  }\n\n  const fetchApplications = async () => {",
     "} finally {\n      setLoading(false)\n    }\n  }\n\n  // fetchApplications already defined above"),
])

# Fix RefundTracking.tsx - remove trailing import
fix_file('src/pages/RefundTracking.tsx', [
    ("}\nimport { Building2, FileText, Clock, Download } from 'lucide-react'",
     "}"),
])

# Fix AuditTrail.tsx - missing closing div and TableCell
fix_file('src/pages/AuditTrail.tsx', [
    ("                        </TableCell>\n                      </TableRow>\n                    ))}\n                  </TableBody>\n                </Table>\n              </div>\n\n              {/* Pagination */}",
     "                        </TableCell>\n                      </div>\n                    </TableCell>\n                    </TableRow>\n                    ))}\n                  </TableBody>\n                </Table>\n              </div>\n\n              {/* Pagination */}"),
    ("            )}\n          </CardContent>\n        </Card>\n      </div>\n    </div>\n  )\n}\n\nimport { Database, Edit, Trash2, RefreshCw, Search, Filter, ChevronLeft, ChevronRight } from 'lucide-react'",
     "            )}\n          </CardContent>\n        </Card>\n      </div>\n    </div>\n  )\n}\n\nimport { Database, Edit, Trash2, RefreshCw, Search, Filter, ChevronLeft, ChevronRight } from 'lucide-react'"),
])

# Fix EInvoicing.tsx - unescaped > in text
fix_file('src/pages/EInvoicing.tsx', [
    ("B2B invoices >₹500", "B2B invoices {'>'}₹500"),
    ("B2B invoices >₹50,000", "B2B invoices {'>'}₹50,000"),
    ("goods movement >₹500", "goods movement {'>'}₹500"),
])

# Fix EWayBills.tsx - unescaped > in text
fix_file('src/pages/EWayBills.tsx', [
    ("goods movement >₹50,000", "goods movement {'>'}₹50,000"),
])

# Fix ITCReversal.tsx - unescaped > in text
fix_file('src/pages/ITCReversal.tsx', [
    ("Rule 37: Non-payment to Supplier (>180 days)", "Rule 37: Non-payment to Supplier ({'>'}180 days)"),
    ("Rule 37: Non-payment to Supplier (> 180 days)", "Rule 37: Non-payment to Supplier ({'>'} 180 days)"),
])

# Fix ITCReversal.tsx - ternary in className
fix_file('src/pages/ITCReversal.tsx', [
    ("className={m.tax_diff > 1 ? 'text-red-600' : 'text-green-600'}>{formatCurrency(m.tax_diff)}",
     "className={(m.tax_diff > 1 ? 'text-red-600' : 'text-green-600')}>{formatCurrency(m.tax_diff)}"),
])

# Fix ImportExport.tsx - missing closing brace
fix_file('src/pages/ImportExport.tsx', [
    ("} finally {\n      setLoading(false)\n    }\n  }\n\n  const fileToBase64",
     "} finally {\n      setLoading(false)\n    }\n  }\n\n  const fileToBase64"),
])

# Fix RefundTracking.tsx - duplicate fetchApplications
fix_file('src/pages/RefundTracking.tsx', [
    ("} finally {\n      setLoading(false)\n    }\n  }\n\n  const fetchApplications = async () => {",
     "} finally {\n      setLoading(false)\n    }\n  }"),
])

# Fix RefundTracking.tsx - remove trailing import
fix_file('src/pages/RefundTracking.tsx', [
    ("}\nimport { Building2, FileText, Clock, Download } from 'lucide-react'",
     "}"),
])

# Fix AuditTrail.tsx - missing closing div and TableCell
fix_file('src/pages/AuditTrail.tsx', [
    ("                        </TableCell>\n                      </TableRow>\n                    ))}\n                  </TableBody>\n                </Table>\n              </div>\n\n              {/* Pagination */}",
     "                        </TableCell>\n                      </div>\n                    </TableCell>\n                    </TableRow>\n                    ))}\n                  </TableBody>\n                </Table>\n              </div>\n\n              {/* Pagination */}"),
    ("            )}\n          </CardContent>\n        </Card>\n      </div>\n    </div>\n  )\n}\n\nimport { Database, Edit, Trash2, RefreshCw, Search, Filter, ChevronLeft, ChevronRight } from 'lucide-react'",
     "            )}\n          </CardContent>\n        </Card>\n      </div>\n    </div>\n  )\n}\n\nimport { Database, Edit, Trash2, RefreshCw, Search, Filter, ChevronLeft, ChevronRight } from 'lucide-react'"),
])

# Fix EWayBills.tsx - unescaped >
fix_file('src/pages/EWayBills.tsx', [
    ("goods movement >₹50,000", "goods movement {'>'}₹50,000"),
])

# Fix ITCReversal.tsx - unescaped >
fix_file('src/pages/ITCReversal.tsx', [
    ("Rule 37: Non-payment to Supplier (>180 days)", "Rule 37: Non-payment to Supplier ({'>'}180 days)"),
    ("Rule 37: Non-payment to Supplier (> 180 days)", "Rule 37: Non-payment to Supplier ({'>'} 180 days)"),
])

# Fix ITCReversal.tsx - ternary in className
fix_file('src/pages/ITCReversal.tsx', [
    ("className={m.tax_diff > 1 ? 'text-red-600' : 'text-green-600'}>{formatCurrency(m.tax_diff)}",
     "className={(m.tax_diff > 1 ? 'text-red-600' : 'text-green-600')}>{formatCurrency(m.tax_diff)}"),
])

# Fix ImportExport.tsx - missing closing brace for handleImportSubmit
fix_file('src/pages/ImportExport.tsx', [
    ("} finally {\n      setLoading(false)\n    }\n  }\n\n  const fileToBase64",
     "} finally {\n      setLoading(false)\n    }\n  }\n\n  const fileToBase64"),
])

# Fix RefundTracking.tsx - duplicate fetchApplications
fix_file('src/pages/RefundTracking.tsx', [
    ("} finally {\n      setLoading(false)\n    }\n  }\n\n  const fetchApplications = async () => {",
     "} finally {\n      setLoading(false)\n    }\n  }"),
])

# Fix RefundTracking.tsx - remove trailing import
fix_file('src/pages/RefundTracking.tsx', [
    ("}\nimport { Building2, FileText, Clock, Download } from 'lucide-react'",
     "}"),
])

# Fix AuditTrail.tsx - missing closing div and TableCell
fix_file('src/pages/AuditTrail.tsx', [
    ("                        </TableCell>\n                      </TableRow>\n                    ))}\n                  </TableBody>\n                </Table>\n              </div>\n\n              {/* Pagination */}",
     "                        </TableCell>\n                      </div>\n                    </TableCell>\n                    </TableRow>\n                    ))}\n                  </TableBody\n                </Table>\n              </div>\n\n              {/* Pagination */}"),
    ("            )}\n          </CardContent>\n        </Card>\n      </div>\n    </div>\n  )\n}\n\nimport { Database, Edit, Trash2, RefreshCw, Search, Filter, ChevronLeft, ChevronRight } from 'lucide-react'",
     "            )}\n          </CardContent>\n        </Card>\n      </div>\n    </div>\n  )\n}\n\nimport { Database, Edit, Trash2, RefreshCw, Search, Filter, ChevronLeft, ChevronRight } from 'lucide-react'"),
])

print("All fixes applied!")
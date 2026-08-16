with open('src/pages/GSTR2AReconciliation.tsx', 'rb') as f:
    content = f.read()

import re
# More flexible regex
new_content = re.sub(
    rb'(variant=\{m\.gstr2a\?\.invoice_type === \'B2B\' \? \'default\' : \'secondary\'\})\{m\.gstr2a\?\.invoice_type\}',
    rb'variant={(m.gstr2a?.invoice_type === \'B2B\' ? \'default\' : \'secondary\')}{m.gstr2a?.invoice_type}',
    content
)

with open('src/pages/GSTR2AReconciliation.tsx', 'wb') as f:
    f.write(content)
print('Fixed via regex v2!')
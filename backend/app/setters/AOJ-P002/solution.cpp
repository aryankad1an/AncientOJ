#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int t;
    cin >> t;
    while (t--) {
        long long a, b, c;
        cin >> a >> b >> c;

        long long sum = a + b + c;
        if (sum % 3 != 0) {
            cout << -1 << '\n';
            continue;
        }

        // a pile above the average gives away its extra candies, one move each,
        // and the piles below it need exactly that many
        long long avg = sum / 3, moves = 0;
        for (long long x : {a, b, c}) moves += max(0LL, x - avg);
        cout << moves << '\n';
    }
    return 0;
}

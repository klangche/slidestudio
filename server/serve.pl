#!/usr/bin/perl
# SlideStudio local server for macOS. Uses only the Perl that ships with macOS.
use strict;
use warnings;
use IO::Socket::INET;
use File::Basename qw(dirname);
use File::Spec;

my $PORT = 8000;    # Fixed: the browser keeps your saved work per address.
my $URL  = "http://localhost:$PORT/";
my $ROOT = File::Spec->rel2abs( File::Spec->catdir( dirname(__FILE__), '..', 'app' ) );
my %TYPES = (
    html => 'text/html; charset=utf-8',
    js   => 'text/javascript; charset=utf-8',
    css  => 'text/css; charset=utf-8',
    json => 'application/json; charset=utf-8',
    svg  => 'image/svg+xml',
    png  => 'image/png',
);
$| = 1;
$SIG{CHLD} = 'IGNORE';
$SIG{PIPE} = 'IGNORE';

sub open_browser {
    return if $ENV{SLIDESTUDIO_NO_BROWSER};
    system( $^O eq 'darwin' ? 'open' : 'xdg-open', $URL );
}

sub already_running {
    my $socket = IO::Socket::INET->new( PeerAddr => "127.0.0.1:$PORT", Timeout => 2 ) or return 0;
    print {$socket} "GET /__slidestudio HTTP/1.0\r\nHost: localhost\r\n\r\n";
    local $/;
    local $SIG{ALRM} = sub { die "timeout\n" };
    my $reply = eval { alarm 3; my $all = <$socket>; alarm 0; $all };
    return defined $reply && $reply =~ /slidestudio-server/;
}

my $server = IO::Socket::INET->new(
    LocalAddr => '127.0.0.1',
    LocalPort => $PORT,
    Listen    => 64,
    ReuseAddr => 1,
);
if ( !$server ) {
    if ( already_running() ) {
        print "SlideStudio is already running. Opening $URL\n";
        open_browser();
        exit 0;
    }
    print "Port $PORT is used by another program. Close it and start SlideStudio again.\n";
    exit 1;
}

sub reply {
    my ( $client, $status, $type, $body, $head ) = @_;
    print {$client} "HTTP/1.1 $status\r\nContent-Type: $type\r\nContent-Length: ", length($body),
        "\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n", $head ? '' : $body;
}

sub serve {
    my ($client) = @_;
    alarm 30;    # Drop connections that never send a request.
    my $line = <$client> // return;
    while ( defined( my $header = <$client> ) ) { last if $header =~ /^\r?\n$/ }
    alarm 0;
    my ( $method, $path ) = $line =~ m{^(GET|HEAD) (/[^ ?#]*)} or return;
    $path =~ s/%([0-9A-Fa-f]{2})/chr hex $1/ge;
    my $head = $method eq 'HEAD';
    return reply( $client, '200 OK', 'text/plain', 'slidestudio-server', $head )
        if $path eq '/__slidestudio';
    $path .= 'index.html' if $path =~ m{/$};
    my $file = "$ROOT$path";
    if ( $path !~ m{(^|/)\.\.(/|$)|\0|\\} && -f $file && open my $handle, '<:raw', $file ) {
        local $/;
        my $body = <$handle> // '';
        my ($extension) = $file =~ /\.(\w+)$/;
        return reply( $client, '200 OK', $TYPES{ $extension // '' } // 'application/octet-stream',
            $body, $head );
    }
    reply( $client, '404 Not Found', 'text/plain', 'Not found', $head );
}

print "\nSlideStudio is running at $URL\n";
print "Keep this window open. Close it to stop.\n\n";
open_browser();

while (1) {
    my $client = $server->accept or next;
    my $pid = fork;
    if ( defined $pid && $pid == 0 ) {
        close $server;
        serve($client);
        exit 0;
    }
    serve($client) if !defined $pid;
    close $client;
}
